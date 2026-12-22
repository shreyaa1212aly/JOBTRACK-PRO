import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { cleanupUploadedFile } from '../middleware/upload.js';
import {
  createDocumentFieldsSchema,
  uploadVersionFieldsSchema,
} from '../validators/documentSchemas.js';
import {
  listDocuments,
  createDocument,
  getDocumentById,
  updateDocument,
  setDefaultResume,
  addDocumentVersion,
  getDocumentDownloadInfo,
  deleteDocument,
} from '../services/documentService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function resolveUploadDir(req) {
  return req.app.locals.uploadDir || env.uploadDir;
}

function parseWithZod(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'root',
        message: issue.message,
      }))
    );
  }
  return result.data;
}

export function listDocumentsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listDocuments(db, req.user.id, req.validatedQuery ?? {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function createDocumentHandler(req, res, next) {
  try {
    const fields = parseWithZod(createDocumentFieldsSchema, req.body);
    const db = resolveDb(req);
    const result = createDocument(db, req.user.id, {
      ...fields,
      file: req.file,
    });
    return res.status(201).json(result);
  } catch (err) {
    cleanupUploadedFile(req.file?.path);
    return next(err);
  }
}

export function getDocumentHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = getDocumentById(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function updateDocumentHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = updateDocument(db, req.user.id, req.validatedParams.id, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function setDefaultResumeHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = setDefaultResume(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function addVersionHandler(req, res, next) {
  try {
    const fields = parseWithZod(uploadVersionFieldsSchema, req.body);
    const db = resolveDb(req);
    const result = addDocumentVersion(db, req.user.id, req.validatedParams.id, {
      ...fields,
      file: req.file,
    });
    return res.status(201).json(result);
  } catch (err) {
    cleanupUploadedFile(req.file?.path);
    return next(err);
  }
}

export function downloadDocumentHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const info = getDocumentDownloadInfo(db, req.user.id, req.validatedParams.id, {
      version: req.validatedQuery?.version,
      uploadDir,
    });

    res.setHeader('Content-Type', info.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${info.safeDownloadFilename}"`
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.sendFile(info.filePath, (err) => {
      if (err && !res.headersSent) {
        return next(err);
      }
      return undefined;
    });
  } catch (err) {
    return next(err);
  }
}

export function deleteDocumentHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const result = deleteDocument(db, req.user.id, req.validatedParams.id, {
      uploadDir,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
