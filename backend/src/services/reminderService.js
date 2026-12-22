import { AppError } from '../middleware/errorHandler.js';
import {
  DEFAULT_TIMEZONE,
  addDaysToDateString,
  getLocalDateInTimeZone,
  isValidTimeZone,
  zonedDateTimeToUtcIso,
} from '../utils/timezone.js';

export const INTERVIEW_REMINDER_LEAD_MINUTES = 120;

const REMINDER_SELECT_SQL = `
  SELECT
    r.*,
    ja.company AS company,
    ja.role_title AS role_title,
    i.interview_type AS interview_type,
    i.scheduled_date AS scheduled_date,
    i.scheduled_time AS scheduled_time
  FROM reminders r
  LEFT JOIN job_applications ja
    ON ja.id = r.application_id AND ja.user_id = r.user_id
  LEFT JOIN interviews i
    ON i.id = r.interview_id AND i.user_id = r.user_id
`;

function mapReminderRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    application_id:
      row.application_id === null || row.application_id === undefined
        ? null
        : Number(row.application_id),
    interview_id:
      row.interview_id === null || row.interview_id === undefined
        ? null
        : Number(row.interview_id),
    contact_id:
      row.contact_id === null || row.contact_id === undefined
        ? null
        : Number(row.contact_id),
    reminder_type: String(row.reminder_type),
    status: String(row.status),
    title: String(row.title),
    message: String(row.message ?? ''),
    due_at: String(row.due_at),
    dedupe_key: row.dedupe_key ?? null,
    email_status: String(row.email_status),
    email_error: String(row.email_error ?? ''),
    triggered_at: row.triggered_at ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    company: row.company ?? null,
    role_title: row.role_title ?? null,
    interview_type: row.interview_type ?? null,
    scheduled_date: row.scheduled_date ?? null,
    scheduled_time: row.scheduled_time ?? null,
  };
}

function resolveUserTimezone(db, userId, explicitTimezone) {
  if (isValidTimeZone(explicitTimezone)) {
    return explicitTimezone.trim();
  }
  const userRow = db
    .prepare('SELECT timezone FROM users WHERE id = ?')
    .get(userId);
  if (userRow && isValidTimeZone(userRow.timezone)) {
    return userRow.timezone.trim();
  }
  return DEFAULT_TIMEZONE;
}

function assertOwnedApplication(db, userId, applicationId) {
  const row = db
    .prepare('SELECT id, company, role_title FROM job_applications WHERE id = ? AND user_id = ?')
    .get(applicationId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Job application not found');
  }
  return row;
}

function assertOwnedInterview(db, userId, interviewId) {
  const row = db
    .prepare(
      `SELECT i.id, i.application_id, i.interview_type, ja.company, ja.role_title
       FROM interviews i
       INNER JOIN job_applications ja
         ON ja.id = i.application_id AND ja.user_id = i.user_id
       WHERE i.id = ? AND i.user_id = ?`
    )
    .get(interviewId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Interview not found');
  }
  return row;
}

function findOwnedReminderRow(db, userId, reminderId) {
  const row = db
    .prepare(`${REMINDER_SELECT_SQL} WHERE r.id = ? AND r.user_id = ?`)
    .get(reminderId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Reminder not found');
  }
  return row;
}

/**
 * Transactional hook invoked on application create/update/status change.
 * Schedules a 5-day follow-up reminder at 09:00 local time when status === 'Applied',
 * or cancels pending follow-up reminders when status leaves 'Applied'.
 */
export function syncApplicationFollowUpReminder(
  db,
  { userId, application, userTimezone }
) {
  if (!application || !application.id) {
    return;
  }

  const nowIso = new Date().toISOString();

  if (application.status !== 'Applied') {
    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND application_id = ?
         AND reminder_type = 'follow_up'
         AND status = 'pending'`
    ).run(nowIso, userId, application.id);
    return;
  }

  const tz = resolveUserTimezone(db, userId, userTimezone);
  const baseDate = application.applied_date || getLocalDateInTimeZone(tz);
  const dueDate = addDaysToDateString(baseDate, 5);
  const dueAt = zonedDateTimeToUtcIso(dueDate, '09:00', tz);
  const dedupeKey = `follow_up:app:${application.id}:${dueDate}`;

  db.prepare(
    `UPDATE reminders
     SET status = 'cancelled', updated_at = ?
     WHERE user_id = ?
       AND application_id = ?
       AND reminder_type = 'follow_up'
       AND status = 'pending'
       AND COALESCE(dedupe_key, '') != ?`
  ).run(nowIso, userId, application.id, dedupeKey);

  const title = `Follow up on ${application.company} (${application.role_title})`;
  const message = `It has been 5 days since you applied to ${application.company} for ${application.role_title} (${baseDate}). Consider sending a polite follow-up.`;

  db.prepare(
    `INSERT OR IGNORE INTO reminders (
      user_id, application_id, interview_id, reminder_type, status,
      title, message, due_at, dedupe_key, email_status, email_error,
      created_at, updated_at
    ) VALUES (?, ?, NULL, 'follow_up', 'pending', ?, ?, ?, ?, 'pending', '', ?, ?)`
  ).run(
    userId,
    application.id,
    title,
    message,
    dueAt,
    dedupeKey,
    nowIso,
    nowIso
  );
}

/**
 * Transactional hook invoked on interview create/update.
 * Schedules a 2-hour pre-interview reminder when upcoming, cancels pending follow-ups,
 * schedules a thank-you reminder when completed, and cancels pending reminders when cancelled/missed.
 */
export function syncInterviewReminders(
  db,
  { userId, interview, application, userTimezone }
) {
  if (!interview || !interview.id) {
    return;
  }

  const tz = resolveUserTimezone(db, userId, userTimezone);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let company = application?.company ?? interview.company;
  let roleTitle = application?.role_title ?? interview.role_title;
  if (!company || !roleTitle) {
    const appRow = db
      .prepare('SELECT company, role_title FROM job_applications WHERE id = ? AND user_id = ?')
      .get(interview.application_id, userId);
    company = company || appRow?.company || 'Company';
    roleTitle = roleTitle || appRow?.role_title || 'Role';
  }

  if (interview.status === 'upcoming') {
    const startIso = zonedDateTimeToUtcIso(
      interview.scheduled_date,
      interview.scheduled_time,
      tz
    );
    const startMs = Date.parse(startIso);
    const leadMs = startMs - INTERVIEW_REMINDER_LEAD_MINUTES * 60 * 1000;
    const dueAt =
      startMs >= nowMs && leadMs < nowMs
        ? nowIso
        : new Date(leadMs).toISOString();

    const dedupeKey = `interview:${interview.id}:${interview.scheduled_date}T${interview.scheduled_time}`;

    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND interview_id = ?
         AND reminder_type = 'interview'
         AND status = 'pending'
         AND COALESCE(dedupe_key, '') != ?`
    ).run(nowIso, userId, interview.id, dedupeKey);

    const title = `Upcoming ${interview.interview_type} interview at ${company}`;
    const message = `${roleTitle} interview scheduled on ${interview.scheduled_date} at ${interview.scheduled_time} (${tz}).`;

    db.prepare(
      `INSERT OR IGNORE INTO reminders (
        user_id, application_id, interview_id, reminder_type, status,
        title, message, due_at, dedupe_key, email_status, email_error,
        created_at, updated_at
      ) VALUES (?, ?, ?, 'interview', 'pending', ?, ?, ?, ?, 'pending', '', ?, ?)`
    ).run(
      userId,
      interview.application_id,
      interview.id,
      title,
      message,
      dueAt,
      dedupeKey,
      nowIso,
      nowIso
    );

    // Cancel any pending follow-up reminders once an interview is scheduled
    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND application_id = ?
         AND reminder_type = 'follow_up'
         AND status = 'pending'`
    ).run(nowIso, userId, interview.application_id);
    return;
  }

  if (interview.status === 'completed') {
    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND interview_id = ?
         AND reminder_type = 'interview'
         AND status = 'pending'`
    ).run(nowIso, userId, interview.id);

    const dedupeKey = `thank_you:interview:${interview.id}`;
    const title = `Send thank-you note for ${company} interview`;
    const message = `Your ${interview.interview_type} interview for ${roleTitle} at ${company} is completed. Send a thank-you note while the conversation is fresh.`;

    db.prepare(
      `INSERT OR IGNORE INTO reminders (
        user_id, application_id, interview_id, reminder_type, status,
        title, message, due_at, dedupe_key, email_status, email_error,
        created_at, updated_at
      ) VALUES (?, ?, ?, 'thank_you', 'pending', ?, ?, ?, ?, 'pending', '', ?, ?)`
    ).run(
      userId,
      interview.application_id,
      interview.id,
      title,
      message,
      nowIso,
      dedupeKey,
      nowIso,
      nowIso
    );
    return;
  }

  if (interview.status === 'cancelled' || interview.status === 'missed') {
    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND interview_id = ?
         AND reminder_type IN ('interview', 'thank_you')
         AND status = 'pending'`
    ).run(nowIso, userId, interview.id);
  }
}

/**
 * Transactional hook invoked on recruiter contact create/update.
 * Schedules a follow-up reminder at 09:00 local user time on `next_follow_up_date`
 * when status !== 'archived', or cancels pending follow-up reminders otherwise.
 */
export function syncContactFollowUpReminder(
  db,
  { userId, contact, userTimezone }
) {
  if (!contact || !contact.id) {
    return;
  }

  const nowIso = new Date().toISOString();

  if (!contact.next_follow_up_date || contact.status === 'archived') {
    db.prepare(
      `UPDATE reminders
       SET status = 'cancelled', updated_at = ?
       WHERE user_id = ?
         AND contact_id = ?
         AND reminder_type = 'follow_up'
         AND status = 'pending'`
    ).run(nowIso, userId, contact.id);
    return;
  }

  const tz = resolveUserTimezone(db, userId, userTimezone);
  const dueDate = contact.next_follow_up_date;
  const dueAt = zonedDateTimeToUtcIso(dueDate, '09:00', tz);
  const dedupeKey = `follow_up:contact:${contact.id}:${dueDate}`;

  db.prepare(
    `UPDATE reminders
     SET status = 'cancelled', updated_at = ?
     WHERE user_id = ?
       AND contact_id = ?
       AND reminder_type = 'follow_up'
       AND status = 'pending'
       AND COALESCE(dedupe_key, '') != ?`
  ).run(nowIso, userId, contact.id, dedupeKey);

  const title = `Follow up with ${contact.name} (${contact.company})`;
  const message = `Scheduled follow-up with ${contact.name} at ${contact.company} on ${dueDate}.`;

  db.prepare(
    `INSERT OR IGNORE INTO reminders (
      user_id, application_id, interview_id, contact_id, reminder_type, status,
      title, message, due_at, dedupe_key, email_status, email_error,
      created_at, updated_at
    ) VALUES (?, NULL, NULL, ?, 'follow_up', 'pending', ?, ?, ?, ?, 'pending', '', ?, ?)`
  ).run(
    userId,
    contact.id,
    title,
    message,
    dueAt,
    dedupeKey,
    nowIso,
    nowIso
  );
}

/**
 * Cancels and cleans up reminders linked to a deleted recruiter contact inside a transaction.
 */
export function cancelContactReminders(db, userId, contactId) {
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE reminders
     SET status = 'cancelled', updated_at = ?
     WHERE user_id = ?
       AND contact_id = ?
       AND status = 'pending'`
  ).run(nowIso, userId, contactId);

  db.prepare(
    'DELETE FROM reminders WHERE user_id = ? AND contact_id = ?'
  ).run(userId, contactId);
}

export function listReminders(db, userId, query = {}) {
  const {
    status,
    reminder_type: reminderType,
    application_id: applicationId,
    interview_id: interviewId,
  } = query;

  const conditions = ['r.user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('r.status = ?');
    params.push(status);
  }

  if (reminderType) {
    conditions.push('r.reminder_type = ?');
    params.push(reminderType);
  }

  if (applicationId !== undefined) {
    conditions.push('r.application_id = ?');
    params.push(applicationId);
  }

  if (interviewId !== undefined) {
    conditions.push('r.interview_id = ?');
    params.push(interviewId);
  }

  const rows = db
    .prepare(
      `${REMINDER_SELECT_SQL}
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.due_at ASC, r.id ASC`
    )
    .all(...params);

  return {
    reminders: rows.map(mapReminderRow),
  };
}

export function createCustomReminder(db, userId, payload) {
  let applicationId = payload.application_id ?? null;
  const interviewId = payload.interview_id ?? null;

  if (applicationId !== null) {
    assertOwnedApplication(db, userId, applicationId);
  }

  if (interviewId !== null) {
    const ownedInterview = assertOwnedInterview(db, userId, interviewId);
    if (applicationId !== null && Number(ownedInterview.application_id) !== applicationId) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        {
          field: 'interview_id',
          message: 'Interview does not belong to the specified application',
        },
      ]);
    }
    if (applicationId === null) {
      applicationId = Number(ownedInterview.application_id);
    }
  }

  let dueAt;
  if (payload.due_at) {
    dueAt = payload.due_at;
  } else {
    const tz = resolveUserTimezone(db, userId);
    dueAt = zonedDateTimeToUtcIso(payload.due_date, payload.due_time || '09:00', tz);
  }

  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      `INSERT INTO reminders (
        user_id, application_id, interview_id, reminder_type, status,
        title, message, due_at, dedupe_key, email_status, email_error,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, NULL, 'pending', '', ?, ?)`
    )
    .run(
      userId,
      applicationId,
      interviewId,
      payload.reminder_type ?? 'custom',
      payload.title,
      payload.message ?? '',
      dueAt,
      nowIso,
      nowIso
    );

  const createdRow = findOwnedReminderRow(db, userId, Number(result.lastInsertRowid));
  return {
    reminder: mapReminderRow(createdRow),
  };
}

export function updateReminder(db, userId, reminderId, payload) {
  const existing = findOwnedReminderRow(db, userId, reminderId);

  const nextTitle = payload.title !== undefined ? payload.title : existing.title;
  const nextMessage = payload.message !== undefined ? payload.message : existing.message;
  const nextStatus = payload.status !== undefined ? payload.status : existing.status;

  let nextDueAt = existing.due_at;
  if (payload.due_at) {
    nextDueAt = payload.due_at;
  } else if (payload.due_date) {
    const tz = resolveUserTimezone(db, userId);
    nextDueAt = zonedDateTimeToUtcIso(payload.due_date, payload.due_time || '09:00', tz);
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE reminders
     SET title = ?,
         message = ?,
         due_at = ?,
         status = ?,
         updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextTitle, nextMessage, nextDueAt, nextStatus, nowIso, reminderId, userId);

  const updatedRow = findOwnedReminderRow(db, userId, reminderId);
  return {
    reminder: mapReminderRow(updatedRow),
  };
}

export function deleteReminder(db, userId, reminderId) {
  const result = db
    .prepare('DELETE FROM reminders WHERE id = ? AND user_id = ?')
    .run(reminderId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Reminder not found');
  }

  return {
    message: 'Reminder deleted',
    id: reminderId,
  };
}
