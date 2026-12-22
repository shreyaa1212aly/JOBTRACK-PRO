import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  assertOwnedApplication,
  assertOwnedContact,
  assertOwnedContactIds,
  assertOwnedDocument,
  assertOwnedDocumentIds,
} from '../utils/ownership.js';
import {
  DEFAULT_TIMEZONE,
  getLocalDateInTimeZone,
  isValidTimeZone,
} from '../utils/timezone.js';
import { syncApplicationFollowUpReminder } from './reminderService.js';

const SORT_COLUMN_MAP = Object.freeze({
  applied_date: 'applied_date',
  created_at: 'created_at',
  updated_at: 'updated_at',
  company: 'company',
  status: 'status',
});

function getUserTimezone(db, userId) {
  const row = db.prepare('SELECT timezone FROM users WHERE id = ?').get(userId);
  if (row && isValidTimeZone(row.timezone)) {
    return row.timezone.trim();
  }
  return DEFAULT_TIMEZONE;
}

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function mapApplicationRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    company: row.company,
    role_title: row.role_title,
    status: row.status,
    applied_date: row.applied_date ?? null,
    job_url: row.job_url ?? '',
    location: row.location ?? '',
    work_mode: row.work_mode,
    salary_min: row.salary_min === null || row.salary_min === undefined ? null : Number(row.salary_min),
    salary_max: row.salary_max === null || row.salary_max === undefined ? null : Number(row.salary_max),
    source: row.source ?? '',
    notes: row.notes ?? '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapHistoryRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    application_id: Number(row.application_id),
    user_id: Number(row.user_id),
    from_status: row.from_status ?? null,
    to_status: row.to_status,
    note: row.note ?? '',
    changed_at: row.changed_at,
  };
}

function findOwnedApplication(db, userId, applicationId) {
  return assertOwnedApplication(db, userId, applicationId);
}

function mapLinkedDocumentRow(row) {
  if (!row) {
    return null;
  }
  const latestVersion =
    row.latest_version_id !== null && row.latest_version_id !== undefined
      ? {
          id: Number(row.latest_version_id),
          version_number: Number(row.latest_version_number),
          original_filename: row.latest_original_filename,
          mime_type: row.latest_mime_type,
          file_size: Number(row.latest_file_size),
          version_note: row.latest_version_note ?? '',
          created_at: row.latest_created_at,
        }
      : null;

  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: row.name,
    document_type: row.document_type,
    is_default: Boolean(row.is_default),
    current_version: Number(row.current_version),
    linked_version:
      row.linked_version === null || row.linked_version === undefined
        ? null
        : Number(row.linked_version),
    linked_at: row.linked_at,
    latestVersion,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function getLinkedDocumentsForApplication(db, userId, applicationId) {
  const rows = db
    .prepare(
      `SELECT
         d.id,
         d.user_id,
         d.name,
         d.document_type,
         d.is_default,
         d.current_version,
         d.created_at,
         d.updated_at,
         ad.linked_version AS linked_version,
         ad.created_at AS linked_at,
         dv.id AS latest_version_id,
         dv.version_number AS latest_version_number,
         dv.original_filename AS latest_original_filename,
         dv.mime_type AS latest_mime_type,
         dv.file_size AS latest_file_size,
         dv.version_note AS latest_version_note,
         dv.created_at AS latest_created_at
       FROM application_documents ad
       INNER JOIN documents d
         ON d.id = ad.document_id AND d.user_id = ad.user_id
       LEFT JOIN document_versions dv
         ON dv.document_id = d.id AND dv.version_number = d.current_version
       WHERE ad.application_id = ? AND ad.user_id = ?
       ORDER BY d.document_type DESC, ad.created_at DESC, d.id DESC`
    )
    .all(applicationId, userId);

  return rows.map(mapLinkedDocumentRow);
}

function syncApplicationDocuments(txDb, userId, applicationId, documentIds, nowIso) {
  const uniqueDocIds = assertOwnedDocumentIds(txDb, userId, documentIds);

  txDb
    .prepare('DELETE FROM application_documents WHERE application_id = ? AND user_id = ?')
    .run(applicationId, userId);

  if (uniqueDocIds.length === 0) {
    return;
  }

  const getVersionStmt = txDb.prepare(
    'SELECT current_version FROM documents WHERE id = ? AND user_id = ?'
  );
  const insertLinkStmt = txDb.prepare(
    `INSERT INTO application_documents (
       user_id, application_id, document_id, linked_version, created_at
     ) VALUES (?, ?, ?, ?, ?)`
  );

  for (const docId of uniqueDocIds) {
    const docRow = getVersionStmt.get(docId, userId);
    insertLinkStmt.run(
      userId,
      applicationId,
      docId,
      docRow ? Number(docRow.current_version) : 1,
      nowIso
    );
  }
}

function mapLinkedContactRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: row.name,
    company: row.company,
    designation: row.designation ?? '',
    email: row.email ?? '',
    phone: row.phone ?? '',
    linkedin_url: row.linkedin_url ?? '',
    status: row.status,
    next_follow_up_date: row.next_follow_up_date ?? null,
    last_contacted_at: row.last_contacted_at ?? null,
    notes: row.notes ?? '',
    linked_at: row.linked_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function getLinkedContactsForApplication(db, userId, applicationId) {
  const rows = db
    .prepare(
      `SELECT
         rc.id,
         rc.user_id,
         rc.name,
         rc.company,
         rc.designation,
         rc.email,
         rc.phone,
         rc.linkedin_url,
         rc.status,
         rc.next_follow_up_date,
         rc.last_contacted_at,
         rc.notes,
         rc.created_at,
         rc.updated_at,
         ac.created_at AS linked_at
       FROM application_contacts ac
       INNER JOIN recruiter_contacts rc
         ON rc.id = ac.contact_id AND rc.user_id = ac.user_id
       WHERE ac.application_id = ? AND ac.user_id = ?
       ORDER BY ac.created_at DESC, rc.id DESC`
    )
    .all(applicationId, userId);

  return rows.map(mapLinkedContactRow);
}

function syncApplicationContacts(txDb, userId, applicationId, contactIds, nowIso) {
  const uniqueContactIds = assertOwnedContactIds(txDb, userId, contactIds);

  txDb
    .prepare('DELETE FROM application_contacts WHERE application_id = ? AND user_id = ?')
    .run(applicationId, userId);

  if (uniqueContactIds.length === 0) {
    return;
  }

  const insertLinkStmt = txDb.prepare(
    `INSERT INTO application_contacts (
       user_id, application_id, contact_id, created_at
     ) VALUES (?, ?, ?, ?)`
  );

  for (const contactId of uniqueContactIds) {
    insertLinkStmt.run(userId, applicationId, contactId, nowIso);
  }
}

export function listApplications(db, userId, query = {}) {
  const {
    search,
    status,
    work_mode: workMode,
    sort_by: sortBy = 'updated_at',
    sort_order: sortOrder = 'desc',
    page = 1,
    limit = 20,
  } = query;

  const conditions = ['user_id = ?'];
  const params = [userId];

  if (status) {
    conditions.push('status = ?');
    params.push(status);
  }

  if (workMode) {
    conditions.push('work_mode = ?');
    params.push(workMode);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(company LIKE ? ESCAPE '\\' OR role_title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR notes LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern, pattern, pattern);
  }

  const whereClause = conditions.join(' AND ');
  const sortColumn = SORT_COLUMN_MAP[sortBy] || 'updated_at';
  const orderDirection = sortOrder === 'asc' ? 'ASC' : 'DESC';
  const offset = (page - 1) * limit;

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM job_applications WHERE ${whereClause}`)
    .get(...params);
  const total = Number(countRow?.total ?? 0);

  const rows = db
    .prepare(
      `SELECT *
       FROM job_applications
       WHERE ${whereClause}
       ORDER BY ${sortColumn} ${orderDirection}, id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  return {
    applications: rows.map(mapApplicationRow),
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

export function createApplication(db, userId, payload) {
  return withTransaction(db, (txDb) => {
    const userTimezone = getUserTimezone(txDb, userId);
    const status = payload.status ?? 'Saved';
    const appliedDate =
      payload.applied_date !== undefined && payload.applied_date !== null
        ? payload.applied_date
        : status !== 'Saved'
          ? getLocalDateInTimeZone(userTimezone)
          : null;

    const now = new Date().toISOString();

    const insertResult = txDb
      .prepare(
        `INSERT INTO job_applications (
          user_id, company, role_title, status, applied_date,
          job_url, location, work_mode, salary_min, salary_max,
          source, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        payload.company,
        payload.role_title,
        status,
        appliedDate,
        payload.job_url ?? '',
        payload.location ?? '',
        payload.work_mode ?? 'Remote',
        payload.salary_min ?? null,
        payload.salary_max ?? null,
        payload.source ?? '',
        payload.notes ?? '',
        now,
        now
      );

    const applicationId = Number(insertResult.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO status_history (
          application_id, user_id, from_status, to_status, note, changed_at
        ) VALUES (?, ?, NULL, ?, ?, ?)`
      )
      .run(applicationId, userId, status, 'Application created', now);

    if (payload.document_ids !== undefined) {
      syncApplicationDocuments(txDb, userId, applicationId, payload.document_ids, now);
    }

    if (payload.contact_ids !== undefined) {
      syncApplicationContacts(txDb, userId, applicationId, payload.contact_ids, now);
    }

    const createdRow = txDb
      .prepare('SELECT * FROM job_applications WHERE id = ? AND user_id = ?')
      .get(applicationId, userId);

    const application = mapApplicationRow(createdRow);
    syncApplicationFollowUpReminder(txDb, {
      userId,
      application,
      userTimezone,
    });

    return {
      application,
    };
  });
}

export function getApplicationById(db, userId, applicationId) {
  const appRow = findOwnedApplication(db, userId, applicationId);
  const historyRows = db
    .prepare(
      `SELECT *
       FROM status_history
       WHERE application_id = ? AND user_id = ?
       ORDER BY changed_at DESC, id DESC`
    )
    .all(applicationId, userId);

  const documents = getLinkedDocumentsForApplication(db, userId, applicationId);
  const contacts = getLinkedContactsForApplication(db, userId, applicationId);

  return {
    application: mapApplicationRow(appRow),
    history: historyRows.map(mapHistoryRow),
    documents,
    contacts,
  };
}

export function updateApplication(db, userId, applicationId, payload) {
  return withTransaction(db, (txDb) => {
    const existing = findOwnedApplication(txDb, userId, applicationId);
    const userTimezone = getUserTimezone(txDb, userId);

    const nextCompany = payload.company !== undefined ? payload.company : existing.company;
    const nextRoleTitle = payload.role_title !== undefined ? payload.role_title : existing.role_title;
    const nextStatus = payload.status !== undefined ? payload.status : existing.status;
    const statusChanged = nextStatus !== existing.status;

    let nextAppliedDate =
      payload.applied_date !== undefined ? payload.applied_date : (existing.applied_date ?? null);

    if (
      statusChanged &&
      existing.status === 'Saved' &&
      nextStatus !== 'Saved' &&
      nextAppliedDate === null &&
      payload.applied_date === undefined
    ) {
      nextAppliedDate = getLocalDateInTimeZone(userTimezone);
    }

    const nextJobUrl = payload.job_url !== undefined ? payload.job_url : existing.job_url;
    const nextLocation = payload.location !== undefined ? payload.location : existing.location;
    const nextWorkMode = payload.work_mode !== undefined ? payload.work_mode : existing.work_mode;
    const nextSalaryMin =
      payload.salary_min !== undefined ? payload.salary_min : (existing.salary_min ?? null);
    const nextSalaryMax =
      payload.salary_max !== undefined ? payload.salary_max : (existing.salary_max ?? null);
    const nextSource = payload.source !== undefined ? payload.source : existing.source;
    const nextNotes = payload.notes !== undefined ? payload.notes : existing.notes;

    if (
      nextSalaryMin !== null &&
      nextSalaryMax !== null &&
      Number(nextSalaryMax) < Number(nextSalaryMin)
    ) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
        {
          field: 'salary_max',
          message: 'Maximum salary must be greater than or equal to minimum salary',
        },
      ]);
    }

    const now = new Date().toISOString();

    txDb
      .prepare(
        `UPDATE job_applications
         SET company = ?,
             role_title = ?,
             status = ?,
             applied_date = ?,
             job_url = ?,
             location = ?,
             work_mode = ?,
             salary_min = ?,
             salary_max = ?,
             source = ?,
             notes = ?,
             updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(
        nextCompany,
        nextRoleTitle,
        nextStatus,
        nextAppliedDate,
        nextJobUrl,
        nextLocation,
        nextWorkMode,
        nextSalaryMin,
        nextSalaryMax,
        nextSource,
        nextNotes,
        now,
        applicationId,
        userId
      );

    if (statusChanged) {
      const statusNote =
        payload.status_note && payload.status_note.trim() !== ''
          ? payload.status_note.trim()
          : 'Status updated';

      txDb
        .prepare(
          `INSERT INTO status_history (
            application_id, user_id, from_status, to_status, note, changed_at
          ) VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(applicationId, userId, existing.status, nextStatus, statusNote, now);
    }

    if (payload.document_ids !== undefined) {
      syncApplicationDocuments(txDb, userId, applicationId, payload.document_ids, now);
    }

    if (payload.contact_ids !== undefined) {
      syncApplicationContacts(txDb, userId, applicationId, payload.contact_ids, now);
    }

    const updatedRow = findOwnedApplication(txDb, userId, applicationId);
    const application = mapApplicationRow(updatedRow);
    syncApplicationFollowUpReminder(txDb, {
      userId,
      application,
      userTimezone,
    });

    return {
      application,
    };
  });
}

export function updateApplicationStatus(db, userId, applicationId, { status, note = '' }) {
  return withTransaction(db, (txDb) => {
    const existing = findOwnedApplication(txDb, userId, applicationId);

    if (status === existing.status) {
      return {
        application: mapApplicationRow(existing),
        historyEntry: null,
      };
    }

    const userTimezone = getUserTimezone(txDb, userId);
    let nextAppliedDate = existing.applied_date ?? null;
    if (existing.status === 'Saved' && status !== 'Saved' && nextAppliedDate === null) {
      nextAppliedDate = getLocalDateInTimeZone(userTimezone);
    }

    const now = new Date().toISOString();

    txDb
      .prepare(
        `UPDATE job_applications
         SET status = ?, applied_date = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(status, nextAppliedDate, now, applicationId, userId);

    const historyNote = note && note.trim() !== '' ? note.trim() : 'Status updated';
    const historyInsert = txDb
      .prepare(
        `INSERT INTO status_history (
          application_id, user_id, from_status, to_status, note, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(applicationId, userId, existing.status, status, historyNote, now);

    const updatedRow = findOwnedApplication(txDb, userId, applicationId);
    const historyRow = txDb
      .prepare('SELECT * FROM status_history WHERE id = ? AND user_id = ?')
      .get(Number(historyInsert.lastInsertRowid), userId);

    const application = mapApplicationRow(updatedRow);
    syncApplicationFollowUpReminder(txDb, {
      userId,
      application,
      userTimezone,
    });

    return {
      application,
      historyEntry: mapHistoryRow(historyRow),
    };
  });
}

export function deleteApplication(db, userId, applicationId) {
  const result = db
    .prepare('DELETE FROM job_applications WHERE id = ? AND user_id = ?')
    .run(applicationId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Job application not found');
  }

  return {
    message: 'Application deleted',
    id: applicationId,
  };
}

export function getApplicationHistory(db, userId, applicationId) {
  findOwnedApplication(db, userId, applicationId);

  const rows = db
    .prepare(
      `SELECT *
       FROM status_history
       WHERE application_id = ? AND user_id = ?
       ORDER BY changed_at DESC, id DESC`
    )
    .all(applicationId, userId);

  return {
    history: rows.map(mapHistoryRow),
  };
}

export function listApplicationDocuments(db, userId, applicationId) {
  findOwnedApplication(db, userId, applicationId);
  return {
    documents: getLinkedDocumentsForApplication(db, userId, applicationId),
  };
}

export function attachDocumentToApplication(db, userId, applicationId, documentId) {
  return withTransaction(db, (txDb) => {
    findOwnedApplication(txDb, userId, applicationId);
    const ownedDoc = assertOwnedDocument(txDb, userId, documentId);
    const now = new Date().toISOString();

    txDb
      .prepare(
        `INSERT INTO application_documents (
           user_id, application_id, document_id, linked_version, created_at
         ) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(application_id, document_id)
         DO UPDATE SET linked_version = excluded.linked_version`
      )
      .run(userId, applicationId, documentId, Number(ownedDoc.current_version), now);

    return {
      documents: getLinkedDocumentsForApplication(txDb, userId, applicationId),
    };
  });
}

export function detachDocumentFromApplication(db, userId, applicationId, documentId) {
  findOwnedApplication(db, userId, applicationId);

  const result = db
    .prepare(
      'DELETE FROM application_documents WHERE application_id = ? AND document_id = ? AND user_id = ?'
    )
    .run(applicationId, documentId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Linked document not found for this application');
  }

  return {
    message: 'Document association removed',
    documents: getLinkedDocumentsForApplication(db, userId, applicationId),
  };
}

export function listApplicationContacts(db, userId, applicationId) {
  findOwnedApplication(db, userId, applicationId);
  return {
    contacts: getLinkedContactsForApplication(db, userId, applicationId),
  };
}

export function attachContactToApplication(db, userId, applicationId, contactId) {
  return withTransaction(db, (txDb) => {
    findOwnedApplication(txDb, userId, applicationId);
    assertOwnedContact(txDb, userId, contactId);
    const now = new Date().toISOString();

    txDb
      .prepare(
        `INSERT OR IGNORE INTO application_contacts (
           user_id, application_id, contact_id, created_at
         ) VALUES (?, ?, ?, ?)`
      )
      .run(userId, applicationId, contactId, now);

    return {
      contacts: getLinkedContactsForApplication(txDb, userId, applicationId),
    };
  });
}

export function detachContactFromApplication(db, userId, applicationId, contactId) {
  findOwnedApplication(db, userId, applicationId);

  const result = db
    .prepare(
      'DELETE FROM application_contacts WHERE application_id = ? AND contact_id = ? AND user_id = ?'
    )
    .run(applicationId, contactId, userId);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Linked recruiter contact not found for this application');
  }

  return {
    message: 'Contact association removed',
    contacts: getLinkedContactsForApplication(db, userId, applicationId),
  };
}
