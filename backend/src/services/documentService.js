import fs from 'node:fs';
import path from 'node:path';
import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { assertOwnedDocument, resolveSafeUploadPath } from '../utils/ownership.js';

function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function deriveDocumentName(explicitName, originalFilename) {
  if (explicitName && explicitName.trim() !== '') {
    return explicitName.trim().slice(0, 150);
  }
  const stem = path
    .basename(String(originalFilename || ''), path.extname(String(originalFilename || '')))
    .trim();
  return (stem || 'Untitled Document').slice(0, 150);
}

function sanitizeDownloadFilename(originalFilename) {
  const base = path.basename(String(originalFilename || 'document'));
  const cleaned = base.replace(/["\r\n\\/]/g, '_').trim();
  return cleaned || 'document';
}

function mapVersionRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    document_id: Number(row.document_id),
    user_id: Number(row.user_id),
    version_number: Number(row.version_number),
    original_filename: String(row.original_filename),
    mime_type: String(row.mime_type),
    file_size: Number(row.file_size),
    version_note: String(row.version_note ?? ''),
    created_at: String(row.created_at),
  };
}

function mapLatestVersionSummary(row) {
  if (!row || row.latest_version_id === null || row.latest_version_id === undefined) {
    return null;
  }
  return {
    id: Number(row.latest_version_id),
    version_number: Number(row.latest_version_number),
    original_filename: String(row.latest_original_filename),
    mime_type: String(row.latest_mime_type),
    file_size: Number(row.latest_file_size),
    version_note: String(row.latest_version_note ?? ''),
    created_at: String(row.latest_created_at),
  };
}

function mapDocumentRow(row) {
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: String(row.name),
    document_type: String(row.document_type),
    is_default: Boolean(row.is_default),
    current_version: Number(row.current_version),
    versionsCount: Number(row.versions_count ?? 0),
    linkedApplicationsCount: Number(row.linked_applications_count ?? 0),
    latestVersion: mapLatestVersionSummary(row),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

const DOCUMENT_SUMMARY_SELECT_SQL = `
  SELECT
    d.*,
    (
      SELECT COUNT(*)
      FROM document_versions dv_count
      WHERE dv_count.document_id = d.id AND dv_count.user_id = d.user_id
    ) AS versions_count,
    (
      SELECT COUNT(*)
      FROM application_documents ad_count
      WHERE ad_count.document_id = d.id AND ad_count.user_id = d.user_id
    ) AS linked_applications_count,
    lv.id AS latest_version_id,
    lv.version_number AS latest_version_number,
    lv.original_filename AS latest_original_filename,
    lv.mime_type AS latest_mime_type,
    lv.file_size AS latest_file_size,
    lv.version_note AS latest_version_note,
    lv.created_at AS latest_created_at
  FROM documents d
  LEFT JOIN document_versions lv
    ON lv.document_id = d.id
    AND lv.user_id = d.user_id
    AND lv.version_number = d.current_version
`;

function fetchDocumentSummary(db, userId, documentId) {
  const row = db
    .prepare(`${DOCUMENT_SUMMARY_SELECT_SQL} WHERE d.id = ? AND d.user_id = ?`)
    .get(documentId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  return mapDocumentRow(row);
}

function fetchVersionsForDocument(db, userId, documentId) {
  const rows = db
    .prepare(
      `SELECT *
       FROM document_versions
       WHERE document_id = ? AND user_id = ?
       ORDER BY version_number DESC, id DESC`
    )
    .all(documentId, userId);

  return rows.map(mapVersionRow);
}

export function listDocuments(db, userId, query = {}) {
  const { document_type: documentType, search, is_default: isDefault } = query;

  const conditions = ['d.user_id = ?'];
  const params = [userId];

  if (documentType) {
    conditions.push('d.document_type = ?');
    params.push(documentType);
  }

  if (typeof isDefault === 'boolean') {
    conditions.push('d.is_default = ?');
    params.push(isDefault ? 1 : 0);
  }

  if (search && search.trim() !== '') {
    const pattern = `%${escapeLikePattern(search.trim())}%`;
    conditions.push(
      "(d.name LIKE ? ESCAPE '\\' OR COALESCE(lv.original_filename, '') LIKE ? ESCAPE '\\')"
    );
    params.push(pattern, pattern);
  }

  const rows = db
    .prepare(
      `${DOCUMENT_SUMMARY_SELECT_SQL}
       WHERE ${conditions.join(' AND ')}
       ORDER BY d.is_default DESC, d.updated_at DESC, d.id DESC`
    )
    .all(...params);

  return {
    documents: rows.map(mapDocumentRow),
  };
}

export function createDocument(
  db,
  userId,
  { name, document_type: documentType, is_default: isDefault = false, version_note: versionNote = '', file }
) {
  if (documentType !== 'resume' && isDefault) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only resumes can be set as default', [
      { field: 'is_default', message: 'Only resumes can be set as the default document' },
    ]);
  }

  return withTransaction(db, (txDb) => {
    const nowIso = new Date().toISOString();
    const resolvedName = deriveDocumentName(name, file.originalname);
    const defaultFlag = documentType === 'resume' && isDefault ? 1 : 0;

    if (defaultFlag === 1) {
      txDb
        .prepare(
          `UPDATE documents
           SET is_default = 0, updated_at = ?
           WHERE user_id = ? AND document_type = 'resume' AND is_default = 1`
        )
        .run(nowIso, userId);
    }

    const docInsert = txDb
      .prepare(
        `INSERT INTO documents (
          user_id, name, document_type, is_default, current_version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?)`
      )
      .run(userId, resolvedName, documentType, defaultFlag, nowIso, nowIso);

    const documentId = Number(docInsert.lastInsertRowid);

    txDb
      .prepare(
        `INSERT INTO document_versions (
          document_id, user_id, version_number, original_filename,
          stored_filename, mime_type, file_size, version_note, created_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        documentId,
        userId,
        String(file.originalname),
        String(file.filename),
        String(file.canonicalMimeType || file.mimetype),
        Number(file.size),
        versionNote ?? '',
        nowIso
      );

    return {
      document: fetchDocumentSummary(txDb, userId, documentId),
      versions: fetchVersionsForDocument(txDb, userId, documentId),
    };
  });
}

export function getDocumentById(db, userId, documentId) {
  assertOwnedDocument(db, userId, documentId);

  const document = fetchDocumentSummary(db, userId, documentId);
  const versions = fetchVersionsForDocument(db, userId, documentId);

  const linkedRows = db
    .prepare(
      `SELECT
         ja.id,
         ja.company,
         ja.role_title,
         ja.status,
         ad.linked_version,
         ad.created_at AS linked_at
       FROM application_documents ad
       INNER JOIN job_applications ja
         ON ja.id = ad.application_id AND ja.user_id = ad.user_id
       WHERE ad.document_id = ? AND ad.user_id = ?
       ORDER BY ad.created_at DESC, ja.id DESC`
    )
    .all(documentId, userId);

  const linkedApplications = linkedRows.map((row) => ({
    id: Number(row.id),
    company: String(row.company),
    role_title: String(row.role_title),
    status: String(row.status),
    linked_version:
      row.linked_version === null || row.linked_version === undefined
        ? null
        : Number(row.linked_version),
    linked_at: String(row.linked_at),
  }));

  return {
    document,
    versions,
    linkedApplications,
  };
}

export function updateDocument(db, userId, documentId, payload) {
  return withTransaction(db, (txDb) => {
    const existing = assertOwnedDocument(txDb, userId, documentId);

    if (payload.is_default === true && existing.document_type !== 'resume') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Only resumes can be set as default', [
        { field: 'is_default', message: 'Only resumes can be set as the default document' },
      ]);
    }

    const nowIso = new Date().toISOString();
    const nextName = payload.name !== undefined ? payload.name.trim() : existing.name;
    const nextIsDefault =
      payload.is_default !== undefined
        ? payload.is_default
          ? 1
          : 0
        : Number(existing.is_default);

    if (nextIsDefault === 1) {
      txDb
        .prepare(
          `UPDATE documents
           SET is_default = 0, updated_at = ?
           WHERE user_id = ? AND document_type = 'resume' AND is_default = 1 AND id != ?`
        )
        .run(nowIso, userId, documentId);
    }

    txDb
      .prepare(
        `UPDATE documents
         SET name = ?, is_default = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(nextName, nextIsDefault, nowIso, documentId, userId);

    return {
      document: fetchDocumentSummary(txDb, userId, documentId),
    };
  });
}

export function setDefaultResume(db, userId, documentId) {
  const existing = assertOwnedDocument(db, userId, documentId);
  if (existing.document_type !== 'resume') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Only resumes can be set as default', [
      { field: 'document_type', message: 'Cover letters cannot be marked as default resume' },
    ]);
  }
  return updateDocument(db, userId, documentId, { is_default: true });
}

export function addDocumentVersion(
  db,
  userId,
  documentId,
  { version_note: versionNote = '', file }
) {
  return withTransaction(db, (txDb) => {
    const existing = assertOwnedDocument(txDb, userId, documentId);
    const nextVersion = Number(existing.current_version) + 1;
    const nowIso = new Date().toISOString();

    const verInsert = txDb
      .prepare(
        `INSERT INTO document_versions (
          document_id, user_id, version_number, original_filename,
          stored_filename, mime_type, file_size, version_note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        documentId,
        userId,
        nextVersion,
        String(file.originalname),
        String(file.filename),
        String(file.canonicalMimeType || file.mimetype),
        Number(file.size),
        versionNote ?? '',
        nowIso
      );

    txDb
      .prepare(
        `UPDATE documents
         SET current_version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(nextVersion, nowIso, documentId, userId);

    const verRow = txDb
      .prepare('SELECT * FROM document_versions WHERE id = ? AND user_id = ?')
      .get(Number(verInsert.lastInsertRowid), userId);

    return {
      document: fetchDocumentSummary(txDb, userId, documentId),
      version: mapVersionRow(verRow),
      versions: fetchVersionsForDocument(txDb, userId, documentId),
    };
  });
}

export function getDocumentDownloadInfo(db, userId, documentId, { version, uploadDir }) {
  const doc = assertOwnedDocument(db, userId, documentId);
  const targetVersion = version ?? Number(doc.current_version);

  const verRow = db
    .prepare(
      `SELECT *
       FROM document_versions
       WHERE document_id = ? AND user_id = ? AND version_number = ?`
    )
    .get(documentId, userId, targetVersion);

  if (!verRow) {
    throw new AppError(404, 'NOT_FOUND', 'Document version not found');
  }

  const filePath = resolveSafeUploadPath(uploadDir, verRow.stored_filename);
  if (!fs.existsSync(filePath)) {
    throw new AppError(404, 'NOT_FOUND', 'Document file not found in storage');
  }

  return {
    filePath,
    mimeType: String(verRow.mime_type),
    originalFilename: String(verRow.original_filename),
    safeDownloadFilename: sanitizeDownloadFilename(verRow.original_filename),
  };
}

export function deleteDocument(db, userId, documentId, { uploadDir }) {
  const storedFilenames = withTransaction(db, (txDb) => {
    assertOwnedDocument(txDb, userId, documentId);

    const versionRows = txDb
      .prepare(
        'SELECT stored_filename FROM document_versions WHERE document_id = ? AND user_id = ?'
      )
      .all(documentId, userId);

    txDb
      .prepare('DELETE FROM documents WHERE id = ? AND user_id = ?')
      .run(documentId, userId);

    return versionRows.map((row) => String(row.stored_filename));
  });

  for (const storedFilename of storedFilenames) {
    try {
      const targetPath = resolveSafeUploadPath(uploadDir, storedFilename);
      fs.unlinkSync(targetPath);
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        // Ignore missing disk files during delete cleanup
      }
    }
  }

  return {
    message: 'Document deleted',
    id: documentId,
  };
}
