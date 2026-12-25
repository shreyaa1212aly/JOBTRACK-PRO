import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { closeDb } from './connection.js';
import { resolveDbPath, resolveUploadDir } from '../config/storage.js';

function quoteSqliteString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function copyDirectoryContents(sourceDir, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  if (!fs.existsSync(sourceDir)) {
    return 0;
  }

  const entries = fs.readdirSync(sourceDir, { withFileTypes: true });
  let count = 0;

  for (const entry of entries) {
    const src = path.join(sourceDir, entry.name);
    const dest = path.join(targetDir, entry.name);
    if (entry.isDirectory()) {
      count += copyDirectoryContents(src, dest);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dest);
      count += 1;
    }
  }

  return count;
}

function formatBackupTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

/**
 * Creates a consistent WAL-safe SQLite snapshot via `VACUUM INTO` and copies
 * all uploaded documents plus a verification manifest into `backupDir`.
 *
 * @param {{ dbPath?: string, uploadDir?: string, backupDir?: string }} [options]
 */
export function createStorageBackup({
  dbPath = resolveDbPath(),
  uploadDir = resolveUploadDir(),
  backupDir,
} = {}) {
  if (!dbPath || dbPath === ':memory:') {
    throw new Error('Cannot create a file backup from an :memory: SQLite database');
  }
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Source SQLite database does not exist: ${dbPath}`);
  }

  const resolvedBackupDir = backupDir
    ? path.resolve(backupDir)
    : path.resolve(path.dirname(dbPath), 'backups', `jobtrack-backup-${formatBackupTimestamp()}`);
  const dbBackupPath = path.join(resolvedBackupDir, 'jobtrack.db');
  const uploadsBackupDir = path.join(resolvedBackupDir, 'uploads');
  const manifestPath = path.join(resolvedBackupDir, 'manifest.json');

  fs.mkdirSync(resolvedBackupDir, { recursive: true });
  if (fs.existsSync(dbBackupPath)) {
    throw new Error(`Backup target already exists: ${dbBackupPath}`);
  }

  const sourceDb = new DatabaseSync(dbPath);
  try {
    sourceDb.exec('PRAGMA busy_timeout = 5000;');
    sourceDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    sourceDb.exec(`VACUUM INTO ${quoteSqliteString(dbBackupPath)};`);
  } finally {
    sourceDb.close();
  }

  const checkDb = new DatabaseSync(dbBackupPath, { readOnly: true });
  let integrityCheck = 'unknown';
  let migrationCount = 0;
  try {
    const row = checkDb.prepare('PRAGMA integrity_check;').get();
    integrityCheck = String(row?.integrity_check || 'unknown');
    if (integrityCheck !== 'ok') {
      throw new Error(`Backup integrity check failed: ${integrityCheck}`);
    }
    try {
      const migRow = checkDb.prepare('SELECT COUNT(*) AS count FROM migrations').get();
      migrationCount = Number(migRow?.count ?? 0);
    } catch {
      migrationCount = 0;
    }
  } finally {
    checkDb.close();
  }

  const copiedFiles = copyDirectoryContents(uploadDir, uploadsBackupDir);

  const manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    dbFile: 'jobtrack.db',
    uploadsDir: 'uploads',
    copiedFiles,
    migrationCount,
    integrityCheck,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return {
    backupDir: resolvedBackupDir,
    dbBackupPath,
    uploadsBackupDir,
    manifestPath,
    copiedFiles,
    migrationCount,
    integrityCheck,
  };
}

function removeWalSidecars(dbPath) {
  for (const suffix of ['-wal', '-shm']) {
    const sidecar = `${dbPath}${suffix}`;
    if (fs.existsSync(sidecar)) {
      fs.unlinkSync(sidecar);
    }
  }
}

function clearDirectoryFiles(dirPath) {
  if (!fs.existsSync(dirPath)) {
    return;
  }
  for (const entry of fs.readdirSync(dirPath)) {
    fs.rmSync(path.join(dirPath, entry), { recursive: true, force: true });
  }
}

/**
 * Verifies a backup bundle created by `createStorageBackup` and restores
 * both the SQLite database and uploaded documents into target storage paths.
 *
 * @param {{ backupDir: string, dbPath?: string, uploadDir?: string }} options
 */
export function restoreStorageBackup({
  backupDir,
  dbPath = resolveDbPath(),
  uploadDir = resolveUploadDir(),
} = {}) {
  if (!backupDir || !String(backupDir).trim()) {
    throw new Error('backupDir is required to restore storage');
  }
  if (!dbPath || dbPath === ':memory:') {
    throw new Error('Cannot restore into an :memory: SQLite target');
  }

  const resolvedBackupDir = path.resolve(backupDir);
  const manifestPath = path.join(resolvedBackupDir, 'manifest.json');
  const dbBackupPath = path.join(resolvedBackupDir, 'jobtrack.db');
  const uploadsBackupDir = path.join(resolvedBackupDir, 'uploads');

  if (!fs.existsSync(manifestPath) || !fs.existsSync(dbBackupPath)) {
    throw new Error(`Invalid backup directory (missing manifest.json or jobtrack.db): ${resolvedBackupDir}`);
  }

  const checkDb = new DatabaseSync(dbBackupPath, { readOnly: true });
  try {
    const row = checkDb.prepare('PRAGMA integrity_check;').get();
    if (String(row?.integrity_check) !== 'ok') {
      throw new Error(`Refusing restore: backup failed SQLite integrity_check (${row?.integrity_check})`);
    }
  } finally {
    checkDb.close();
  }

  // Close active process SQLite handle if open before replacing target files
  closeDb();

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(uploadDir, { recursive: true });

  removeWalSidecars(dbPath);
  const tempDbTarget = `${dbPath}.restoring-${process.pid}`;
  fs.copyFileSync(dbBackupPath, tempDbTarget);
  fs.renameSync(tempDbTarget, dbPath);

  clearDirectoryFiles(uploadDir);
  const restoredFiles = copyDirectoryContents(uploadsBackupDir, uploadDir);

  return {
    backupDir: resolvedBackupDir,
    restoredDbPath: dbPath,
    uploadDir,
    restoredFiles,
  };
}

function runCli() {
  const mode = process.argv[2];
  if (mode === 'backup') {
    const customDir = process.argv[3];
    const result = createStorageBackup({ backupDir: customDir });
    console.log(
      `Storage backup created cleanly at ${result.backupDir} (db: ${result.dbBackupPath}, files: ${result.copiedFiles}, integrity: ${result.integrityCheck})`
    );
    return;
  }

  if (mode === 'restore') {
    const backupDir = process.argv[3];
    const result = restoreStorageBackup({ backupDir });
    console.log(
      `Storage restored cleanly from ${result.backupDir} -> ${result.restoredDbPath} (${result.restoredFiles} upload files)`
    );
    return;
  }

  console.error('Usage: node src/db/backup.js <backup [targetDir] | restore <backupDir>>');
  process.exitCode = 1;
}

const isCliEntry =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  try {
    runCli();
  } catch (error) {
    console.error('Storage backup/restore failed:', error);
    process.exitCode = 1;
  }
}
