import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const ALLOWED_EXTENSION_MIMES = Object.freeze({
  '.pdf': new Set(['application/pdf']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  '.txt': new Set(['text/plain']),
  '.md': new Set(['text/markdown', 'text/plain']),
});

const CANONICAL_MIME_BY_EXT = Object.freeze({
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
});

export function cleanupUploadedFile(filePath) {
  if (!filePath || typeof filePath !== 'string') {
    return;
  }
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    if (err?.code !== 'ENOENT') {
      // Ignore cleanup errors on already-removed temp files
    }
  }
}

function getTargetUploadDir(req) {
  const dir = req.app?.locals?.uploadDir || env.uploadDir;
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    try {
      const dir = getTargetUploadDir(req);
      cb(null, dir);
    } catch (err) {
      cb(err);
    }
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = Object.hasOwn(ALLOWED_EXTENSION_MIMES, ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = String(file.mimetype || '').toLowerCase();
  const allowedMimes = ALLOWED_EXTENSION_MIMES[ext];

  if (!allowedMimes || !allowedMimes.has(mime)) {
    return cb(
      new AppError(
        400,
        'VALIDATION_ERROR',
        'Unsupported file type. Allowed formats: PDF, DOCX, TXT, MD',
        [
          {
            field: 'file',
            message: 'Allowed formats are .pdf, .docx, .txt, and .md with matching MIME type',
          },
        ]
      )
    );
  }

  return cb(null, true);
}

const uploadInstance = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: env.maxDocumentSizeBytes,
    files: 1,
  },
});

export const uploadSingleDocument = uploadInstance.single('file');

function isValidPdfMagic(buf) {
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

function isValidDocxMagic(buf) {
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
    return false;
  }
  return (
    (buf[2] === 0x03 && buf[3] === 0x04) ||
    (buf[2] === 0x05 && buf[3] === 0x06) ||
    (buf[2] === 0x07 && buf[3] === 0x08)
  );
}

function containsNullByte(buf) {
  return buf.includes(0x00);
}

export function validateUploadedFileContent(req, res, next) {
  if (!req.file) {
    return next(
      new AppError(400, 'VALIDATION_ERROR', 'Document file is required', [
        { field: 'file', message: 'Please attach a PDF, DOCX, TXT, or MD file' },
      ])
    );
  }

  const filePath = req.file.path;
  const ext = path.extname(req.file.originalname || '').toLowerCase();

  try {
    if (!Number.isFinite(req.file.size) || req.file.size <= 0) {
      cleanupUploadedFile(filePath);
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Uploaded file cannot be empty', [
          { field: 'file', message: 'Uploaded file cannot be empty' },
        ])
      );
    }

    const buffer = fs.readFileSync(filePath);

    if (ext === '.pdf' && !isValidPdfMagic(buffer)) {
      cleanupUploadedFile(filePath);
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid PDF file signature', [
          { field: 'file', message: 'File content does not match a valid PDF document' },
        ])
      );
    }

    if (ext === '.docx' && !isValidDocxMagic(buffer)) {
      cleanupUploadedFile(filePath);
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid DOCX file signature', [
          { field: 'file', message: 'File content does not match a valid DOCX archive' },
        ])
      );
    }

    if ((ext === '.txt' || ext === '.md') && containsNullByte(buffer)) {
      cleanupUploadedFile(filePath);
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Text document contains invalid binary bytes', [
          { field: 'file', message: 'Text and Markdown files must contain valid plain text' },
        ])
      );
    }

    if (CANONICAL_MIME_BY_EXT[ext] && ext === '.md' && req.file.mimetype === 'text/plain') {
      req.file.canonicalMimeType = 'text/markdown';
    } else {
      req.file.canonicalMimeType = CANONICAL_MIME_BY_EXT[ext] || req.file.mimetype;
    }

    return next();
  } catch (err) {
    cleanupUploadedFile(filePath);
    return next(err);
  }
}
