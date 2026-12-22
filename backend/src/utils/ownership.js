import path from 'node:path';
import { AppError } from '../middleware/errorHandler.js';

/**
 * Verifies that the given job application exists and belongs to `userId`.
 * Throws 404 NOT_FOUND without leaking whether the ID belongs to another user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number} applicationId
 * @returns {object} Plain application row object
 */
export function assertOwnedApplication(db, userId, applicationId) {
  const numericId = Number(applicationId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new AppError(404, 'NOT_FOUND', 'Job application not found');
  }

  const row = db
    .prepare('SELECT * FROM job_applications WHERE id = ? AND user_id = ?')
    .get(numericId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Job application not found');
  }

  return { ...row };
}

/**
 * Verifies that the given document exists and belongs to `userId`.
 * Throws 404 NOT_FOUND without leaking whether the ID belongs to another user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number} documentId
 * @returns {object} Plain document row object
 */
export function assertOwnedDocument(db, userId, documentId) {
  const numericId = Number(documentId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  const row = db
    .prepare('SELECT * FROM documents WHERE id = ? AND user_id = ?')
    .get(numericId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Document not found');
  }

  return { ...row };
}

/**
 * Deduplicates `documentIds` and verifies every ID exists and belongs to `userId`.
 * Throws 404 NOT_FOUND if any document ID is missing or owned by another user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number[]} documentIds
 * @returns {number[]} Deduplicated positive integer document IDs
 */
export function assertOwnedDocumentIds(db, userId, documentIds) {
  if (!Array.isArray(documentIds) || documentIds.length === 0) {
    return [];
  }

  const uniqueIds = [];
  const seen = new Set();

  for (const rawId of documentIds) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID', [
        { field: 'document_ids', message: 'Each document ID must be a positive integer' },
      ]);
    }
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const ownedRows = db
    .prepare(`SELECT id FROM documents WHERE user_id = ? AND id IN (${placeholders})`)
    .all(userId, ...uniqueIds);

  if (ownedRows.length !== uniqueIds.length) {
    throw new AppError(404, 'NOT_FOUND', 'One or more documents were not found');
  }

  return uniqueIds;
}

export const assertOwnedApplicationIds = assertOwnedDocumentIds;

/**
 * Verifies that the given recruiter contact exists and belongs to `userId`.
 * Throws 404 NOT_FOUND without leaking whether the ID belongs to another user.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number} contactId
 * @returns {object} Plain contact row object
 */
export function assertOwnedContact(db, userId, contactId) {
  const numericId = Number(contactId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    throw new AppError(404, 'NOT_FOUND', 'Recruiter contact not found');
  }

  const row = db
    .prepare('SELECT * FROM recruiter_contacts WHERE id = ? AND user_id = ?')
    .get(numericId, userId);

  if (!row) {
    throw new AppError(404, 'NOT_FOUND', 'Recruiter contact not found');
  }

  return { ...row };
}

/**
 * Deduplicates `contactIds` and verifies every ID exists and belongs to `userId`.
 * Throws 400 VALIDATION_ERROR on non-positive integers or 404 NOT_FOUND if any is missing/unowned.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} userId
 * @param {number[]} contactIds
 * @returns {number[]} Deduplicated positive integer contact IDs
 */
export function assertOwnedContactIds(db, userId, contactIds) {
  if (!Array.isArray(contactIds) || contactIds.length === 0) {
    return [];
  }

  const uniqueIds = [];
  const seen = new Set();

  for (const rawId of contactIds) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid contact ID', [
        { field: 'contact_ids', message: 'Each contact ID must be a positive integer' },
      ]);
    }
    if (!seen.has(id)) {
      seen.add(id);
      uniqueIds.push(id);
    }
  }

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const ownedRows = db
    .prepare(`SELECT id FROM recruiter_contacts WHERE user_id = ? AND id IN (${placeholders})`)
    .all(userId, ...uniqueIds);

  if (ownedRows.length !== uniqueIds.length) {
    throw new AppError(404, 'NOT_FOUND', 'Recruiter contact not found');
  }

  return uniqueIds;
}

/**
 * Resolves `storedFilename` strictly inside `uploadDir`, rejecting any traversal or path separators.
 *
 * @param {string} uploadDir
 * @param {string} storedFilename
 * @returns {string} Safe absolute file path inside `uploadDir`
 */
export function resolveSafeUploadPath(uploadDir, storedFilename) {
  if (typeof uploadDir !== 'string' || uploadDir.trim() === '') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid upload directory');
  }
  if (typeof storedFilename !== 'string' || storedFilename.trim() === '') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file path');
  }

  const trimmed = storedFilename.trim();
  if (
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('..') ||
    trimmed.includes('\0') ||
    path.basename(trimmed) !== trimmed
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file path');
  }

  const resolvedDir = path.resolve(uploadDir);
  const resolvedTarget = path.resolve(resolvedDir, trimmed);
  const prefix = resolvedDir.endsWith(path.sep) ? resolvedDir : `${resolvedDir}${path.sep}`;

  if (!resolvedTarget.startsWith(prefix)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid file path');
  }

  return resolvedTarget;
}
