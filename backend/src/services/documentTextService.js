import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import { FormatError, InvalidPDFException, PDFParse, PasswordException } from 'pdf-parse';
import { env } from '../config/env.js';

export const DEFAULT_MAX_EXTRACTED_CHARS = 6000;
export const DEFAULT_MAX_PDF_PAGES = 15;
export const DEFAULT_EXTRACTION_TIMEOUT_MS = 8000;

function normalizeExtractedText(raw, maxChars = DEFAULT_MAX_EXTRACTED_CHARS) {
  const cleaned = String(raw ?? '')
    .replace(/\0/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!cleaned) {
    return { text: '', truncated: false };
  }
  if (cleaned.length <= maxChars) {
    return { text: cleaned, truncated: false };
  }
  return {
    text: `${cleaned.slice(0, maxChars - 3).trimEnd()}...`,
    truncated: true,
  };
}

class ExtractionTimeoutError extends Error {
  constructor(message = 'Document text extraction timed out') {
    super(message);
    this.name = 'ExtractionTimeoutError';
  }
}

async function withTimeout(promise, timeoutMs) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new ExtractionTimeoutError();
  }
  let timer;
  const timeoutPromise = new Promise((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new ExtractionTimeoutError());
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer);
  }
}

async function extractPlainText(buffer) {
  if (buffer.includes(0x00)) {
    const err = new Error('Text file contains binary null bytes');
    err.code = 'CORRUPTED_DOCUMENT';
    throw err;
  }
  return {
    text: buffer.toString('utf8'),
    pagesProcessed: null,
    totalPages: null,
  };
}

async function extractPdfText(buffer, { maxPages, timeoutMs }) {
  const parser = new PDFParse({ data: buffer, verbosity: 0 });
  try {
    const result = await withTimeout(
      parser.getText({ first: maxPages, pageJoiner: '\n' }),
      timeoutMs
    );
    const totalPages = Number(result?.total ?? 0) || null;
    const pagesProcessed =
      totalPages !== null ? Math.min(totalPages, maxPages) : null;
    return {
      text: String(result?.text ?? ''),
      pagesProcessed,
      totalPages,
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

async function extractDocxText(buffer, { timeoutMs }) {
  const result = await withTimeout(mammoth.extractRawText({ buffer }), timeoutMs);
  return {
    text: String(result?.value ?? ''),
    pagesProcessed: null,
    totalPages: null,
  };
}

const EXTRACTORS_BY_MIME = Object.freeze({
  'text/plain': extractPlainText,
  'text/markdown': extractPlainText,
  'application/pdf': extractPdfText,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': extractDocxText,
});

function resolveDocumentFormat(mimeType, originalFilename) {
  const normalizedMime = String(mimeType || '').toLowerCase().trim();
  if (EXTRACTORS_BY_MIME[normalizedMime]) {
    return {
      mimeType: normalizedMime,
      extractor: EXTRACTORS_BY_MIME[normalizedMime],
    };
  }

  const ext = path.extname(String(originalFilename || '')).toLowerCase();
  if (ext === '.txt') {
    return { mimeType: 'text/plain', extractor: extractPlainText };
  }
  if (ext === '.md') {
    return { mimeType: 'text/markdown', extractor: extractPlainText };
  }
  if (ext === '.pdf') {
    return { mimeType: 'application/pdf', extractor: extractPdfText };
  }
  if (ext === '.docx') {
    return {
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      extractor: extractDocxText,
    };
  }

  return null;
}

function classifyExtractionError(err) {
  if (err instanceof ExtractionTimeoutError || err?.name === 'ExtractionTimeoutError') {
    return {
      status: 'timeout',
      note: 'Document text extraction timed out. Try a smaller or simpler document.',
    };
  }

  const msg = String(err?.message || '');
  if (
    err instanceof PasswordException ||
    err?.name === 'PasswordException' ||
    /password|encrypted/i.test(msg)
  ) {
    return {
      status: 'password_protected',
      note: 'Document is password-protected or encrypted. Upload an unprotected copy or paste your resume text.',
    };
  }

  if (
    err instanceof InvalidPDFException ||
    err instanceof FormatError ||
    err?.code === 'CORRUPTED_DOCUMENT' ||
    /invalid|corrupt|malformed|central directory|unexpected end|not a zip|xml/i.test(msg)
  ) {
    return {
      status: 'corrupted',
      note: 'Document appears corrupted or malformed and could not be read.',
    };
  }

  return {
    status: 'corrupted',
    note: 'Document text could not be extracted because the file structure is invalid.',
  };
}

/**
 * Extracts bounded plain text from PDF, DOCX, TXT, or MD files with size, page, and timeout limits.
 *
 * @param {object} params
 * @param {string} params.filePath
 * @param {string} [params.mimeType]
 * @param {string} [params.originalFilename]
 * @param {number} [params.maxBytes]
 * @param {number} [params.maxPages]
 * @param {number} [params.maxChars]
 * @param {number} [params.timeoutMs]
 */
export async function extractTextFromDocumentFile({
  filePath,
  mimeType = '',
  originalFilename = '',
  maxBytes = env.maxDocumentSizeBytes,
  maxPages = DEFAULT_MAX_PDF_PAGES,
  maxChars = DEFAULT_MAX_EXTRACTED_CHARS,
  timeoutMs = DEFAULT_EXTRACTION_TIMEOUT_MS,
}) {
  const format = resolveDocumentFormat(mimeType, originalFilename);
  if (!format) {
    return {
      supported: false,
      status: 'unsupported',
      text: '',
      truncated: false,
      pagesProcessed: null,
      totalPages: null,
      note: 'Unsupported document format for text extraction. Supported formats: PDF, DOCX, TXT, MD.',
    };
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return {
      supported: false,
      status: 'corrupted',
      text: '',
      truncated: false,
      pagesProcessed: null,
      totalPages: null,
      note: 'Document file could not be read from storage.',
    };
  }

  if (!stat.size || stat.size <= 0) {
    return {
      supported: true,
      status: 'empty',
      text: '',
      truncated: false,
      pagesProcessed: null,
      totalPages: null,
      note: 'Document file is empty and contains no extractable text.',
    };
  }

  if (stat.size > maxBytes) {
    return {
      supported: false,
      status: 'too_large',
      text: '',
      truncated: false,
      pagesProcessed: null,
      totalPages: null,
      note: `Document exceeds the maximum processing size limit of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  const buffer = fs.readFileSync(filePath);

  try {
    const rawResult = await format.extractor(buffer, { maxPages, timeoutMs });
    const normalized = normalizeExtractedText(rawResult.text, maxChars);

    if (!normalized.text) {
      return {
        supported: true,
        status: 'empty',
        text: '',
        truncated: false,
        pagesProcessed: rawResult.pagesProcessed,
        totalPages: rawResult.totalPages,
        note: 'Document contains no extractable text (it may be empty or a scanned image-only document).',
      };
    }

    return {
      supported: true,
      status: 'extracted',
      text: normalized.text,
      truncated: normalized.truncated,
      pagesProcessed: rawResult.pagesProcessed,
      totalPages: rawResult.totalPages,
      note: normalized.truncated
        ? `Resume text truncated to ${maxChars} characters for AI context limits.`
        : '',
    };
  } catch (err) {
    const classified = classifyExtractionError(err);
    return {
      supported: false,
      status: classified.status,
      text: '',
      truncated: false,
      pagesProcessed: null,
      totalPages: null,
      note: classified.note,
    };
  }
}
