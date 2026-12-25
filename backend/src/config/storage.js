import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_ROOT = path.resolve(__dirname, '../..');
export const REPO_ROOT = path.resolve(BACKEND_ROOT, '..');

function resolveFromBackend(rawPath) {
  const trimmed = String(rawPath).trim();
  return path.isAbsolute(trimmed) ? path.normalize(trimmed) : path.resolve(BACKEND_ROOT, trimmed);
}

/**
 * Resolves the root directory used for persistent SQLite data and file uploads.
 * Falls back to `<backendRoot>/data` when `DATA_DIR` is not set, preserving local dev defaults.
 *
 * @param {string} [dataDir]
 * @returns {string}
 */
export function resolveDataDir(dataDir = process.env.DATA_DIR) {
  if (!dataDir || String(dataDir).trim() === '') {
    return path.join(BACKEND_ROOT, 'data');
  }
  return resolveFromBackend(dataDir);
}

/**
 * Resolves the SQLite database path.
 * Precedence: explicit `dbPath` / `process.env.DB_PATH` (including `:memory:`) ->
 * `<resolvedDataDir>/jobtrack.db`.
 *
 * @param {string} [dbPath]
 * @param {string} [dataDir]
 * @returns {string}
 */
export function resolveDbPath(dbPath = process.env.DB_PATH, dataDir = process.env.DATA_DIR) {
  const candidate = dbPath !== undefined && dbPath !== null ? String(dbPath).trim() : '';
  if (candidate) {
    if (candidate === ':memory:') {
      return ':memory:';
    }
    return resolveFromBackend(candidate);
  }
  return path.join(resolveDataDir(dataDir), 'jobtrack.db');
}

/**
 * Resolves the document upload storage directory.
 * Precedence: explicit `uploadDir` / `process.env.UPLOAD_DIR` -> `<resolvedDataDir>/uploads`.
 *
 * @param {string} [uploadDir]
 * @param {string} [dataDir]
 * @returns {string}
 */
export function resolveUploadDir(
  uploadDir = process.env.UPLOAD_DIR,
  dataDir = process.env.DATA_DIR
) {
  const candidate =
    uploadDir !== undefined && uploadDir !== null ? String(uploadDir).trim() : '';
  if (candidate) {
    return resolveFromBackend(candidate);
  }
  return path.join(resolveDataDir(dataDir), 'uploads');
}

function assertWritableDirectory(dirPath, label) {
  if (fs.existsSync(dirPath)) {
    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) {
      throw new Error(`${label} path exists and is not a directory: ${dirPath}`);
    }
  } else {
    fs.mkdirSync(dirPath, { recursive: true });
  }

  const probePath = path.join(
    dirPath,
    `.jobtrack-write-probe-${process.pid}-${crypto.randomUUID()}`
  );
  try {
    fs.writeFileSync(probePath, 'ok', 'utf8');
    fs.unlinkSync(probePath);
  } catch (err) {
    throw new Error(
      `${label} directory is not writable (${dirPath}): ${err?.message || 'permission error'}`
    );
  }
}

/**
 * Ensures configured storage directories exist and are writable at startup.
 *
 * @param {{ dbPath: string, uploadDir: string }} options
 * @returns {{ dbPath: string, uploadDir: string }}
 */
export function ensureStorageReady({ dbPath, uploadDir }) {
  if (dbPath && dbPath !== ':memory:') {
    assertWritableDirectory(path.dirname(dbPath), 'Database parent');
  }
  if (uploadDir) {
    assertWritableDirectory(uploadDir, 'Upload storage');
  }
  return { dbPath, uploadDir };
}
