import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { assertOwnedApplication, assertOwnedContact } from '../utils/ownership.js';
import {
  DEFAULT_TIMEZONE,
  getLocalDateInTimeZone,
  isValidTimeZone,
} from '../utils/timezone.js';
import {
  cancelContactReminders,
  syncContactFollowUpReminder,
} from './reminderService.js';

const CONTACT_SUMMARY_SELECT_SQL = `
  SELECT
    rc.*,
    (
      SELECT COUNT(*)
      FROM recruiter_interactions ri
      WHERE ri.contact_id = rc.id AND ri.user_id = rc.user_id
    ) AS interactions_count,
    (
      SELECT COUNT(*)
      FROM application_contacts ac
      WHERE ac.contact_id = rc.id AND ac.user_id = rc.user_id
    ) AS linked_applications_count
  FROM recruiter_contacts rc
`;

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function getUserTimezone(db, userId) {
  const row = db.prepare('SELECT timezone FROM users WHERE id = ?').get(userId);
  if (row && isValidTimeZone(row.timezone)) {
    return row.timezone.trim();
  }
  return DEFAULT_TIMEZONE;
}

function assertOwnedJobApplicationIds(db, userId, applicationIds) {
  if (!Array.isArray(applicationIds) || applicationIds.length === 0) {
    return [];
  }

  const uniqueIds = [];
  const seen = new Set();
  for (const rawId of applicationIds) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid application ID', [
        { field: 'application_ids', message: 'Each application ID must be a positive integer' },
      ]);
    }
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const ownedRows = db
    .prepare(`SELECT id FROM job_applications WHERE user_id = ? AND id IN (${placeholders})`)
    .all(userId, ...uniqueIds);

  if (ownedRows.length !== uniqueIds.length) {
    throw new AppError(404, 'NOT_FOUND', 'One or more job applications were not found');
  }

  return uniqueIds;
}

function mapContactRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: String(row.name),
    company: String(row.company),
    designation: String(row.designation ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    linkedin_url: String(row.linkedin_url ?? ''),
    status: String(row.status),
    next_follow_up_date: row.next_follow_up_date ?? null,
    last_contacted_at: row.last_contacted_at ?? null,
    notes: String(row.notes ?? ''),
    interactionsCount: Number(row.interactions_count ?? 0),
    linkedApplicationsCount: Number(row.linked_applications_count ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapInteractionRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    contact_id: Number(row.contact_id),
    application_id:
      row.application_id === null || row.application_id === undefined
        ? null
        : Number(row.application_id),
    application_company: row.application_company ?? null,
    application_role_title: row.application_role_title ?? null,
    interaction_type: String(row.interaction_type),
    summary: String(row.summary),
    notes: String(row.notes ?? ''),
    interaction_date: String(row.interaction_date),
    created_at: String(row.created_at),
  };
}

function fetchContactSummary(db, userId, contactId) {
  const row = db
    .prepare(`${CONTACT_SUMMARY_SELECT_SQL} WHERE rc.id = ? AND rc.user_id = ?`)
    .get(contactId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Recruiter contact not found');
  }
  return mapContactRow(row);
}

export function listContacts(db, userId, query = {}) {
  const { search, status, upcoming_follow_up: upcomingFollowUp, company } = query;

  const conditions = ['rc.user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('rc.status = ?');
    params.push(status);
  }

  if (company && company.trim() !== '') {
    const pattern = `%${escapeLikePattern(company.trim())}%`;
    conditions.push("rc.company LIKE ? ESCAPE '\\'");
    params.push(pattern);
  }

  if (upcomingFollowUp === true) {
    const userTimezone = getUserTimezone(db, userId);
    const localToday = getLocalDateInTimeZone(userTimezone);
    conditions.push("rc.next_follow_up_date IS NOT NULL AND rc.next_follow_up_date >= ? AND rc.status != 'archived'");
    params.push(localToday);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(rc.name LIKE ? ESCAPE '\\' OR rc.company LIKE ? ESCAPE '\\' OR rc.designation LIKE ? ESCAPE '\\' OR rc.email LIKE ? ESCAPE '\\' OR rc.notes LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }

  const rows = db
    .prepare(
      `${CONTACT_SUMMARY_SELECT_SQL}
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE WHEN rc.next_follow_up_date IS NULL THEN 1 ELSE 0 END ASC,
                rc.next_follow_up_date ASC,
                rc.updated_at DESC,
                rc.id DESC`
    )
    .all(...params);

  return {
    contacts: rows.map(mapContactRow),
  };
}

export function getUpcomingFollowUps(db, userId, { limit = 5, nowDate = new Date() } = {}) {
  const userTimezone = getUserTimezone(db, userId);
  const localToday = getLocalDateInTimeZone(userTimezone, nowDate);

  const rows = db
    .prepare(
      `${CONTACT_SUMMARY_SELECT_SQL}
       WHERE rc.user_id = ?
         AND rc.status != 'archived'
         AND rc.next_follow_up_date IS NOT NULL
         AND rc.next_follow_up_date >= ?
       ORDER BY rc.next_follow_up_date ASC, rc.updated_at DESC, rc.id ASC
       LIMIT ?`
    )
    .all(userId, localToday, limit);

  return {
    contacts: rows.map(mapContactRow),
  };
}

export function createContact(db, userId, payload) {
  return withTransaction(db, (txDb) => {
    const userTimezone = getUserTimezone(txDb, userId);
    const nowIso = new Date().toISOString();

    const uniqueAppIds =
      payload.application_ids !== undefined
        ? assertOwnedJobApplicationIds(txDb, userId, payload.application_ids)
        : [];

    const insertResult = txDb
      .prepare(
        `INSERT INTO recruiter_contacts (
          user_id, name, company, designation, email, phone,
          linkedin_url, status, next_follow_up_date, last_contacted_at,
          notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        payload.name,
        payload.company,
        payload.designation ?? '',
        payload.email ?? '',
        payload.phone ?? '',
        payload.linkedin_url ?? '',
        payload.status ?? 'active',
        payload.next_follow_up_date ?? null,
        payload.last_contacted_at ?? null,
        payload.notes ?? '',
        nowIso,
        nowIso
      );

    const contactId = Number(insertResult.lastInsertRowid);

    if (uniqueAppIds.length > 0) {
      const linkStmt = txDb.prepare(
        `INSERT OR IGNORE INTO application_contacts (
          user_id, application_id, contact_id, created_at
        ) VALUES (?, ?, ?, ?)`
      );
      for (const appId of uniqueAppIds) {
        linkStmt.run(userId, appId, contactId, nowIso);
      }
    }

    const contact = fetchContactSummary(txDb, userId, contactId);
    syncContactFollowUpReminder(txDb, { userId, contact, userTimezone });

    return { contact };
  });
}

export function getContactById(db, userId, contactId) {
  assertOwnedContact(db, userId, contactId);

  const contact = fetchContactSummary(db, userId, contactId);

  const interactionRows = db
    .prepare(
      `SELECT
         ri.*,
         ja.company AS application_company,
         ja.role_title AS application_role_title
       FROM recruiter_interactions ri
       LEFT JOIN job_applications ja
         ON ja.id = ri.application_id AND ja.user_id = ri.user_id
       WHERE ri.contact_id = ? AND ri.user_id = ?
       ORDER BY ri.interaction_date DESC, ri.id DESC`
    )
    .all(contactId, userId);

  const linkedAppRows = db
    .prepare(
      `SELECT
         ja.id,
         ja.company,
         ja.role_title,
         ja.status,
         ac.created_at AS linked_at
       FROM application_contacts ac
       INNER JOIN job_applications ja
         ON ja.id = ac.application_id AND ja.user_id = ac.user_id
       WHERE ac.contact_id = ? AND ac.user_id = ?
       ORDER BY ac.created_at DESC, ja.id DESC`
    )
    .all(contactId, userId);

  const linkedApplications = linkedAppRows.map((row) => ({
    id: Number(row.id),
    company: String(row.company),
    role_title: String(row.role_title),
    status: String(row.status),
    linked_at: String(row.linked_at),
  }));

  return {
    contact,
    interactions: interactionRows.map(mapInteractionRow),
    linkedApplications,
  };
}

export function updateContact(db, userId, contactId, payload) {
  return withTransaction(db, (txDb) => {
    const existing = assertOwnedContact(txDb, userId, contactId);
    const userTimezone = getUserTimezone(txDb, userId);
    const nowIso = new Date().toISOString();

    if (payload.application_ids !== undefined) {
      const uniqueAppIds = assertOwnedJobApplicationIds(txDb, userId, payload.application_ids);
      txDb
        .prepare('DELETE FROM application_contacts WHERE contact_id = ? AND user_id = ?')
        .run(contactId, userId);

      if (uniqueAppIds.length > 0) {
        const linkStmt = txDb.prepare(
          `INSERT OR IGNORE INTO application_contacts (
            user_id, application_id, contact_id, created_at
          ) VALUES (?, ?, ?, ?)`
        );
        for (const appId of uniqueAppIds) {
          linkStmt.run(userId, appId, contactId, nowIso);
        }
      }
    }

    const nextName = payload.name !== undefined ? payload.name : existing.name;
    const nextCompany = payload.company !== undefined ? payload.company : existing.company;
    const nextDesignation =
      payload.designation !== undefined ? payload.designation : existing.designation;
    const nextEmail = payload.email !== undefined ? payload.email : existing.email;
    const nextPhone = payload.phone !== undefined ? payload.phone : existing.phone;
    const nextLinkedinUrl =
      payload.linkedin_url !== undefined ? payload.linkedin_url : existing.linkedin_url;
    const nextStatus = payload.status !== undefined ? payload.status : existing.status;
    const nextFollowUpDate =
      payload.next_follow_up_date !== undefined
        ? payload.next_follow_up_date
        : (existing.next_follow_up_date ?? null);
    const nextLastContactedAt =
      payload.last_contacted_at !== undefined
        ? payload.last_contacted_at
        : (existing.last_contacted_at ?? null);
    const nextNotes = payload.notes !== undefined ? payload.notes : existing.notes;

    txDb
      .prepare(
        `UPDATE recruiter_contacts
         SET name = ?,
             company = ?,
             designation = ?,
             email = ?,
             phone = ?,
             linkedin_url = ?,
             status = ?,
             next_follow_up_date = ?,
             last_contacted_at = ?,
             notes = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        nextName,
        nextCompany,
        nextDesignation,
        nextEmail,
        nextPhone,
        nextLinkedinUrl,
        nextStatus,
        nextFollowUpDate,
        nextLastContactedAt,
        nextNotes,
        nowIso,
        contactId,
        userId
      );

    const contact = fetchContactSummary(txDb, userId, contactId);
    syncContactFollowUpReminder(txDb, { userId, contact, userTimezone });

    return { contact };
  });
}

export function deleteContact(db, userId, contactId) {
  return withTransaction(db, (txDb) => {
    assertOwnedContact(txDb, userId, contactId);
    cancelContactReminders(txDb, userId, contactId);

    const result = txDb
      .prepare('DELETE FROM recruiter_contacts WHERE id = ? AND user_id = ?')
      .run(contactId, userId);

    if (result.changes === 0) {
      throw new AppError(404, 'NOT_FOUND', 'Recruiter contact not found');
    }

    return {
      message: 'Recruiter contact deleted',
      id: contactId,
    };
  });
}

export function addInteraction(db, userId, contactId, payload) {
  return withTransaction(db, (txDb) => {
    const existing = assertOwnedContact(txDb, userId, contactId);
    const userTimezone = getUserTimezone(txDb, userId);
    const nowIso = new Date().toISOString();

    let applicationId = null;
    if (payload.application_id !== undefined && payload.application_id !== null) {
      assertOwnedApplication(txDb, userId, payload.application_id);
      applicationId = payload.application_id;
    }

    const interactionDate = payload.interaction_date || getLocalDateInTimeZone(userTimezone);

    const insertResult = txDb
      .prepare(
        `INSERT INTO recruiter_interactions (
          user_id, contact_id, application_id, interaction_type,
          summary, notes, interaction_date, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        contactId,
        applicationId,
        payload.interaction_type,
        payload.summary,
        payload.notes ?? '',
        interactionDate,
        nowIso
      );

    const existingLastDate = existing.last_contacted_at
      ? String(existing.last_contacted_at).slice(0, 10)
      : null;

    const nextLastContactedAt =
      !existingLastDate || interactionDate >= existingLastDate
        ? interactionDate
        : existing.last_contacted_at;

    txDb
      .prepare(
        `UPDATE recruiter_contacts
         SET last_contacted_at = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(nextLastContactedAt, nowIso, contactId, userId);

    const interactionRow = txDb
      .prepare(
        `SELECT
           ri.*,
           ja.company AS application_company,
           ja.role_title AS application_role_title
         FROM recruiter_interactions ri
         LEFT JOIN job_applications ja
           ON ja.id = ri.application_id AND ja.user_id = ri.user_id
         WHERE ri.id = ? AND ri.user_id = ?`
      )
      .get(Number(insertResult.lastInsertRowid), userId);

    const contact = fetchContactSummary(txDb, userId, contactId);

    return {
      interaction: mapInteractionRow(interactionRow),
      contact,
    };
  });
}

export function deleteInteraction(db, userId, contactId, interactionId) {
  assertOwnedContact(db, userId, contactId);

  const result = db
    .prepare(
      'DELETE FROM recruiter_interactions WHERE id = ? AND contact_id = ? AND user_id = ?'
    )
    .run(interactionId, contactId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Interaction not found');
  }

  return {
    message: 'Interaction deleted',
    id: interactionId,
  };
}
