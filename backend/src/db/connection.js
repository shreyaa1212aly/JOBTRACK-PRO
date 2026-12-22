import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');
const DEFAULT_DB_PATH = path.resolve(BACKEND_ROOT, 'data/jobtrack.db');

let activeDb = null;
let activeDbPath = null;
let savepointCounter = 0;

/**
 * Resolves a database path relative to the backend root directory unless
 * it is ':memory:' or already absolute.
 *
 * @param {string} [dbPath]
 * @returns {string}
 */
export function resolveDbPath(dbPath) {
  const candidate = dbPath ?? process.env.DB_PATH;
  if (!candidate || candidate.trim() === '') {
    return DEFAULT_DB_PATH;
  }
  const trimmed = candidate.trim();
  if (trimmed === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(BACKEND_ROOT, trimmed);
}

function configureDatabase(db, isMemory) {
  db.exec('PRAGMA foreign_keys = ON;');
  if (!isMemory) {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
}

/**
 * Opens or reuses a configured SQLite DatabaseSync connection.
 *
 * @param {string} [dbPath]
 * @returns {DatabaseSync}
 */
export function getDb(dbPath) {
  if (dbPath === undefined && activeDb && activeDb.isOpen) {
    return activeDb;
  }

  const resolvedPath = resolveDbPath(dbPath);
  const isMemory = resolvedPath === ':memory:';

  if (!isMemory && activeDb && activeDb.isOpen && activeDbPath === resolvedPath) {
    return activeDb;
  }

  if (!isMemory) {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  if (activeDb && activeDb.isOpen && activeDbPath !== ':memory:') {
    activeDb.close();
  }

  const db = new DatabaseSync(resolvedPath);
  configureDatabase(db, isMemory);

  activeDb = db;
  activeDbPath = resolvedPath;

  return db;
}

/**
 * Closes the active database connection if one is open.
 */
export function closeDb() {
  if (activeDb && activeDb.isOpen) {
    activeDb.close();
  }
  activeDb = null;
  activeDbPath = null;
}

/**
 * Executes a callback inside an explicit SQLite transaction (or savepoint if nested).
 *
 * @template T
 * @param {DatabaseSync} db
 * @param {(db: DatabaseSync) => T} fn
 * @returns {T}
 */
export function withTransaction(db, fn) {
  if (!db) {
    throw new TypeError('Database instance is required for withTransaction');
  }
  if (typeof fn !== 'function') {
    throw new TypeError('Transaction callback must be a function');
  }

  const isNested = Boolean(db.isTransaction);
  const savepointName = isNested ? `sp_tx_${++savepointCounter}` : null;

  db.exec(isNested ? `SAVEPOINT ${savepointName};` : 'BEGIN;');

  const commit = () => {
    db.exec(isNested ? `RELEASE SAVEPOINT ${savepointName};` : 'COMMIT;');
  };

  const rollback = () => {
    if (isNested) {
      db.exec(`ROLLBACK TO SAVEPOINT ${savepointName};`);
      db.exec(`RELEASE SAVEPOINT ${savepointName};`);
    } else if (db.isTransaction) {
      db.exec('ROLLBACK;');
    }
  };

  try {
    const result = fn(db);
    if (result && typeof result.then === 'function') {
      return result.then(
        (resolved) => {
          commit();
          return resolved;
        },
        (err) => {
          try {
            rollback();
          } catch {
            // Preserve the original failure if rollback also errors.
          }
          throw err;
        }
      );
    }
    commit();
    return result;
  } catch (err) {
    try {
      rollback();
    } catch {
      // Preserve the original failure if rollback also errors.
    }
    throw err;
  }
}
