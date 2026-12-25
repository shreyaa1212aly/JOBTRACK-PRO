import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-storage-suite-12345';

const tempDirs = [];

function createTempDir(prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  try {
    const { closeDb } = await import('../src/db/connection.js');
    closeDb();
  } catch {
    // Ignore if module failed to load in RED phase
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 3 Persistent Storage, Restart Persistence & Backup/Restore', () => {
  it('resolves DATA_DIR defaults without breaking local defaults or explicit overrides', async () => {
    const {
      BACKEND_ROOT,
      resolveDataDir,
      resolveDbPath,
      resolveUploadDir,
    } = await import('../src/config/storage.js');

    // Local development defaults remain unchanged when DATA_DIR is unset
    assert.equal(resolveDataDir(''), path.join(BACKEND_ROOT, 'data'));
    assert.equal(resolveDbPath('', ''), path.join(BACKEND_ROOT, 'data', 'jobtrack.db'));
    assert.equal(resolveUploadDir('', ''), path.join(BACKEND_ROOT, 'data', 'uploads'));

    // :memory: always wins over DATA_DIR
    assert.equal(resolveDbPath(':memory:', '/var/data'), ':memory:');

    // DATA_DIR sets unified base paths when DB_PATH / UPLOAD_DIR are omitted
    const customData = path.join(os.tmpdir(), 'jobtrack-data-root');
    assert.equal(resolveDataDir(customData), customData);
    assert.equal(resolveDbPath('', customData), path.join(customData, 'jobtrack.db'));
    assert.equal(resolveUploadDir('', customData), path.join(customData, 'uploads'));

    // Explicit DB_PATH / UPLOAD_DIR override DATA_DIR
    const explicitDb = path.join(os.tmpdir(), 'custom-explicit.db');
    const explicitUploads = path.join(os.tmpdir(), 'custom-uploads');
    assert.equal(resolveDbPath(explicitDb, customData), explicitDb);
    assert.equal(resolveUploadDir(explicitUploads, customData), explicitUploads);
  });

  it('ensureStorageReady initializes directories and rejects non-directory upload targets', async () => {
    const { ensureStorageReady } = await import('../src/config/storage.js');
    const root = createTempDir('jobtrack-storage-ready-');
    const dbPath = path.join(root, 'db', 'jobtrack.db');
    const uploadDir = path.join(root, 'uploads');

    const ready = ensureStorageReady({ dbPath, uploadDir });
    assert.equal(ready.dbPath, dbPath);
    assert.equal(ready.uploadDir, uploadDir);
    assert.equal(fs.existsSync(path.dirname(dbPath)), true);
    assert.equal(fs.existsSync(uploadDir), true);

    // Non-directory upload path fails fast with clear error
    const blockingFile = path.join(root, 'not-a-dir');
    fs.writeFileSync(blockingFile, 'occupied');
    assert.throws(
      () => ensureStorageReady({ dbPath: ':memory:', uploadDir: blockingFile }),
      /not writable|directory|EEXIST|ENOTDIR/i
    );
  });

  it('persists SQLite data and uploaded resumes across simulated restarts and supports WAL-safe backup/restore', async () => {
    const { resolveDbPath, resolveUploadDir, ensureStorageReady } = await import('../src/config/storage.js');
    const { createStorageBackup, restoreStorageBackup } = await import('../src/db/backup.js');
    const { initDatabase } = await import('../src/db/migrate.js');
    const { closeDb } = await import('../src/db/connection.js');
    const { createApp } = await import('../src/app.js');

    const dataRoot = createTempDir('jobtrack-persist-data-');
    const backupRoot = createTempDir('jobtrack-persist-backup-');
    const dbPath = resolveDbPath('', dataRoot);
    const uploadDir = resolveUploadDir('', dataRoot);
    ensureStorageReady({ dbPath, uploadDir });

    const emailTransport = createMockEmailTransport();
    const resumeContent = Buffer.from('%PDF-1.4\n%Persistent Resume Payload 2026\n%%EOF\n', 'utf8');

    // Boot 1: write user, application, and uploaded PDF resume
    let db1 = initDatabase(dbPath);
    let app1 = createApp({ db: db1, uploadDir, emailTransport });

    const { token } = await registerAndVerifyUser(app1, emailTransport, {
      name: 'Persistent Candidate',
      email: 'persist@example.com',
      password: 'StrongPassword123!',
    });

    const createAppRes = await request(app1)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        company: 'Northwind Cloud',
        role_title: 'Staff Backend Engineer',
        status: 'Applied',
        work_mode: 'Remote',
      });
    assert.equal(createAppRes.status, 201);
    const applicationId = createAppRes.body.application.id;

    const uploadRes = await request(app1)
      .post('/api/documents')
      .set('Authorization', `Bearer ${token}`)
      .field('name', 'Persistent Resume')
      .field('document_type', 'resume')
      .attach('file', resumeContent, {
        filename: 'persistent-cv.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(uploadRes.status, 201);
    const docId = uploadRes.body.document.id;

    // Simulate clean Render/Node container shutdown (checkpoints WAL + closes DB)
    closeDb();

    // Verify WAL file was checkpointed/truncated on close
    assert.equal(
      fs.existsSync(`${dbPath}-wal`) ? fs.statSync(`${dbPath}-wal`).size : 0,
      0
    );

    // Boot 2: fresh DB handle + fresh Express app reading same persistent directory
    const db2 = initDatabase(dbPath);
    const app2 = createApp({ db: db2, uploadDir, emailTransport });

    const loginRes = await request(app2).post('/api/auth/login').send({
      email: 'persist@example.com',
      password: 'StrongPassword123!',
    });
    assert.equal(loginRes.status, 200);
    const freshToken = loginRes.body.token;

    const fetchedApp = await request(app2)
      .get(`/api/applications/${applicationId}`)
      .set('Authorization', `Bearer ${freshToken}`);
    assert.equal(fetchedApp.status, 200);
    assert.equal(fetchedApp.body.application.company, 'Northwind Cloud');

    const downloadRes = await request(app2)
      .get(`/api/documents/${docId}/download`)
      .set('Authorization', `Bearer ${freshToken}`);
    assert.equal(downloadRes.status, 200);
    assert.deepEqual(Buffer.from(downloadRes.body), resumeContent);

    // Create WAL-safe backup while DB is open, wipe live storage, then restore cleanly
    const backupMeta = createStorageBackup({
      dbPath,
      uploadDir,
      backupDir: path.join(backupRoot, 'snapshot-1'),
    });
    assert.equal(backupMeta.copiedFiles, 1);
    assert.equal(backupMeta.integrityCheck, 'ok');

    closeDb();
    fs.rmSync(dataRoot, { recursive: true, force: true });
    assert.equal(fs.existsSync(dbPath), false);

    const restoreMeta = restoreStorageBackup({
      backupDir: backupMeta.backupDir,
      dbPath,
      uploadDir,
    });
    assert.equal(restoreMeta.restoredFiles, 1);

    // Boot 3: verify restored DB and uploaded file bytes match identically
    const db3 = initDatabase(dbPath);
    const app3 = createApp({ db: db3, uploadDir, emailTransport });
    const postRestoreDownload = await request(app3)
      .get(`/api/documents/${docId}/download`)
      .set('Authorization', `Bearer ${freshToken}`);
    assert.equal(postRestoreDownload.status, 200);
    assert.deepEqual(Buffer.from(postRestoreDownload.body), resumeContent);
  });

  it('configures render.yaml with a persistent disk mounted at /var/data on starter plan', () => {
    const renderYamlPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../render.yaml'
    );
    const content = fs.readFileSync(renderYamlPath, 'utf8');

    assert.match(content, /^\s*plan:\s*starter\b/m);
    assert.match(content, /^\s*disk:\s*$/m);
    assert.match(content, /^\s*mountPath:\s*\/var\/data\b/m);
    assert.match(content, /- key:\s*DATA_DIR\s*\r?\n\s*value:\s*\/var\/data\b/);
    assert.match(content, /- key:\s*DB_PATH\s*\r?\n\s*value:\s*\/var\/data\/jobtrack\.db\b/);
    assert.match(content, /- key:\s*UPLOAD_DIR\s*\r?\n\s*value:\s*\/var\/data\/uploads\b/);
  });
});
