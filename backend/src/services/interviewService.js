import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  DEFAULT_TIMEZONE,
  getLocalDateTimeInTimeZone,
  isValidTimeZone,
} from '../utils/timezone.js';
import { syncInterviewReminders } from './reminderService.js';

function getUserTimezone(db, userId) {
  const row = db.prepare('SELECT timezone FROM users WHERE id = ?').get(userId);
  if (row && isValidTimeZone(row.timezone)) {
    return row.timezone.trim();
  }
  return DEFAULT_TIMEZONE;
}

const INTERVIEW_SELECT_SQL = `
  SELECT
    i.*,
    ja.company AS company,
    ja.role_title AS role_title,
    ja.status AS application_status
  FROM interviews i
  INNER JOIN job_applications ja
    ON ja.id = i.application_id AND ja.user_id = i.user_id
`;

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function parsePrepChecklist(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => ({
      id: String(item.id),
      label: String(item.label),
      done: Boolean(item.done),
    }));
  }
  if (typeof raw !== 'string' || raw.trim() === '') {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map((item) => ({
      id: String(item?.id ?? ''),
      label: String(item?.label ?? ''),
      done: Boolean(item?.done),
    }));
  } catch {
    return [];
  }
}

function mapInterviewRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    application_id: Number(row.application_id),
    company: row.company,
    role_title: row.role_title,
    application_status: row.application_status,
    interview_type: row.interview_type,
    status: row.status,
    scheduled_date: row.scheduled_date,
    scheduled_time: row.scheduled_time,
    duration_minutes: Number(row.duration_minutes),
    location_or_link: row.location_or_link ?? '',
    interviewer_name: row.interviewer_name ?? '',
    prep_checklist: parsePrepChecklist(row.prep_checklist),
    questions: row.questions ?? '',
    feedback: row.feedback ?? '',
    notes: row.notes ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function assertOwnedApplication(db, userId, applicationId) {
  const row = db
    .prepare('SELECT id, company, role_title FROM job_applications WHERE id = ? AND user_id = ?')
    .get(applicationId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Job application not found');
  }
  return {
    id: Number(row.id),
    company: row.company,
    role_title: row.role_title,
  };
}

function findOwnedInterviewRow(db, userId, interviewId) {
  const row = db
    .prepare(`${INTERVIEW_SELECT_SQL} WHERE i.id = ? AND i.user_id = ?`)
    .get(interviewId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Interview not found');
  }
  return row;
}

export function listInterviews(db, userId, query = {}) {
  const {
    status,
    interview_type: interviewType,
    application_id: applicationId,
    from_date: fromDate,
    to_date: toDate,
    search,
  } = query;

  const conditions = ['i.user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('i.status = ?');
    params.push(status);
  }

  if (interviewType) {
    conditions.push('i.interview_type = ?');
    params.push(interviewType);
  }

  if (applicationId !== undefined) {
    conditions.push('i.application_id = ?');
    params.push(applicationId);
  }

  if (fromDate) {
    conditions.push('i.scheduled_date >= ?');
    params.push(fromDate);
  }

  if (toDate) {
    conditions.push('i.scheduled_date <= ?');
    params.push(toDate);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(ja.company LIKE ? ESCAPE '\\' OR ja.role_title LIKE ? ESCAPE '\\' OR i.interviewer_name LIKE ? ESCAPE '\\' OR i.location_or_link LIKE ? ESCAPE '\\' OR i.notes LIKE ? ESCAPE '\\' OR i.questions LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern, pattern, pattern, pattern);
  }

  const rows = db
    .prepare(
      `${INTERVIEW_SELECT_SQL}
       WHERE ${conditions.join(' AND ')}
       ORDER BY i.scheduled_date ASC, i.scheduled_time ASC, i.id ASC`
    )
    .all(...params);

  return {
    interviews: rows.map(mapInterviewRow),
  };
}

export function getUpcomingInterviews(db, userId, { limit = 5, nowDate = new Date() } = {}) {
  const userTimezone = getUserTimezone(db, userId);
  const { date: localToday, time: localTime } = getLocalDateTimeInTimeZone(
    userTimezone,
    nowDate
  );

  const rows = db
    .prepare(
      `${INTERVIEW_SELECT_SQL}
       WHERE i.user_id = ?
         AND i.status = 'upcoming'
         AND (i.scheduled_date > ? OR (i.scheduled_date = ? AND i.scheduled_time >= ?))
       ORDER BY i.scheduled_date ASC, i.scheduled_time ASC, i.id ASC
       LIMIT ?`
    )
    .all(userId, localToday, localToday, localTime, limit);

  return {
    interviews: rows.map(mapInterviewRow),
  };
}

export function createInterview(db, userId, payload) {
  return withTransaction(db, (txDb) => {
    const ownedApplication = assertOwnedApplication(txDb, userId, payload.application_id);
    const userTimezone = getUserTimezone(txDb, userId);

    const now = new Date().toISOString();
    const prepChecklistJson = JSON.stringify(payload.prep_checklist ?? []);

    const result = txDb
      .prepare(
        `INSERT INTO interviews (
          user_id, application_id, interview_type, status,
          scheduled_date, scheduled_time, duration_minutes,
          location_or_link, interviewer_name, prep_checklist,
          questions, feedback, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        payload.application_id,
        payload.interview_type,
        payload.status ?? 'upcoming',
        payload.scheduled_date,
        payload.scheduled_time,
        payload.duration_minutes ?? 45,
        payload.location_or_link ?? '',
        payload.interviewer_name ?? '',
        prepChecklistJson,
        payload.questions ?? '',
        payload.feedback ?? '',
        payload.notes ?? '',
        now,
        now
      );

    const createdRow = findOwnedInterviewRow(txDb, userId, Number(result.lastInsertRowid));
    const interview = mapInterviewRow(createdRow);

    syncInterviewReminders(txDb, {
      userId,
      interview,
      application: ownedApplication,
      userTimezone,
    });

    return {
      interview,
    };
  });
}

export function getInterviewById(db, userId, interviewId) {
  const row = findOwnedInterviewRow(db, userId, interviewId);
  return {
    interview: mapInterviewRow(row),
  };
}

export function updateInterview(db, userId, interviewId, payload) {
  return withTransaction(db, (txDb) => {
    const existing = findOwnedInterviewRow(txDb, userId, interviewId);
    const targetApplicationId =
      payload.application_id !== undefined ? payload.application_id : Number(existing.application_id);
    const ownedApplication = assertOwnedApplication(txDb, userId, targetApplicationId);
    const userTimezone = getUserTimezone(txDb, userId);

    const nextApplicationId = targetApplicationId;
    const nextInterviewType =
      payload.interview_type !== undefined ? payload.interview_type : existing.interview_type;
    const nextStatus = payload.status !== undefined ? payload.status : existing.status;
    const nextScheduledDate =
      payload.scheduled_date !== undefined ? payload.scheduled_date : existing.scheduled_date;
    const nextScheduledTime =
      payload.scheduled_time !== undefined ? payload.scheduled_time : existing.scheduled_time;
    const nextDurationMinutes =
      payload.duration_minutes !== undefined
        ? payload.duration_minutes
        : Number(existing.duration_minutes);
    const nextLocationOrLink =
      payload.location_or_link !== undefined ? payload.location_or_link : existing.location_or_link;
    const nextInterviewerName =
      payload.interviewer_name !== undefined ? payload.interviewer_name : existing.interviewer_name;
    const nextPrepChecklistJson =
      payload.prep_checklist !== undefined
        ? JSON.stringify(payload.prep_checklist)
        : existing.prep_checklist;
    const nextQuestions = payload.questions !== undefined ? payload.questions : existing.questions;
    const nextFeedback = payload.feedback !== undefined ? payload.feedback : existing.feedback;
    const nextNotes = payload.notes !== undefined ? payload.notes : existing.notes;
    const now = new Date().toISOString();

    txDb
      .prepare(
        `UPDATE interviews
         SET application_id = ?,
             interview_type = ?,
             status = ?,
             scheduled_date = ?,
             scheduled_time = ?,
             duration_minutes = ?,
             location_or_link = ?,
             interviewer_name = ?,
             prep_checklist = ?,
             questions = ?,
             feedback = ?,
             notes = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        nextApplicationId,
        nextInterviewType,
        nextStatus,
        nextScheduledDate,
        nextScheduledTime,
        nextDurationMinutes,
        nextLocationOrLink,
        nextInterviewerName,
        nextPrepChecklistJson,
        nextQuestions,
        nextFeedback,
        nextNotes,
        now,
        interviewId,
        userId
      );

    const updatedRow = findOwnedInterviewRow(txDb, userId, interviewId);
    const interview = mapInterviewRow(updatedRow);

    syncInterviewReminders(txDb, {
      userId,
      interview,
      application: ownedApplication,
      userTimezone,
    });

    return {
      interview,
    };
  });
}

export function deleteInterview(db, userId, interviewId) {
  const result = db
    .prepare('DELETE FROM interviews WHERE id = ? AND user_id = ?')
    .run(interviewId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Interview not found');
  }

  return {
    message: 'Interview deleted',
    id: interviewId,
  };
}
