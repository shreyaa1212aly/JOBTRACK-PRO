import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-documents-12345';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');
const VALID_PDF_V2_BUFFER = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Version 2 >>\nendobj\n%%EOF\n', 'utf8');
const VALID_DOCX_BUFFER = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('mock-docx-zip-content')]);
const VALID_TXT_BUFFER = Buffer.from('Cover letter v1: Excited to apply for this engineering role.', 'utf8');
const VALID_MD_BUFFER = Buffer.from('# Cover Letter\n\nTailored markdown cover letter.', 'utf8');
const SPOOFED_EXE_AS_PDF = Buffer.concat([Buffer.from('MZ'), Buffer.from('spoofed-pe-executable-payload')]);
const NULL_BYTE_TXT = Buffer.from('hello\x00binary-payload', 'utf8');

let activeEmailTransport;

async function registerUser(app, email, name = 'Doc User') {
  return registerAndVerifyUser(app, activeEmailTransport, {
    name,
    email,
    password: 'StrongPassword123',
  });
}

describe('Phase 3 Migration, Document Management & Application Linking (/api/documents)', () => {
  let db;
  let uploadDir;
  let app;
  let userA;
  let userB;

  beforeEach(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-qa-docs-'));
    db = initDatabase(':memory:');
    activeEmailTransport = createMockEmailTransport();
    app = createApp({ db, uploadDir, emailTransport: activeEmailTransport });
    userA = await registerUser(app, 'alice.docs@example.com', 'Alice');
    userB = await registerUser(app, 'bob.docs@example.com', 'Bob');
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
    if (uploadDir) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  it('non-destructively migrates a seeded Phases 0-2 database to 004_documents with zero data loss', () => {
    const legacyDb = new DatabaseSync(':memory:');
    try {
      legacyDb.exec('PRAGMA foreign_keys = ON;');
      legacyDb.exec(`
        CREATE TABLE schema_migrations (
          version TEXT PRIMARY KEY,
          applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          target_role TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE job_applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          company TEXT NOT NULL,
          role_title TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Saved',
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote',
          salary_min INTEGER,
          salary_max INTEGER,
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_status TEXT,
          to_status TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE interviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'upcoming',
          scheduled_date TEXT NOT NULL,
          scheduled_time TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL DEFAULT 45,
          location_or_link TEXT NOT NULL DEFAULT '',
          interviewer_name TEXT NOT NULL DEFAULT '',
          prep_checklist TEXT NOT NULL DEFAULT '[]',
          questions TEXT NOT NULL DEFAULT '',
          feedback TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE reminders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
          reminder_type TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          due_at TEXT NOT NULL,
          dedupe_key TEXT,
          email_status TEXT NOT NULL DEFAULT 'pending',
          email_error TEXT NOT NULL DEFAULT '',
          triggered_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(user_id, dedupe_key)
        );
        CREATE TABLE notifications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          reminder_id INTEGER REFERENCES reminders(id) ON DELETE SET NULL,
          application_id INTEGER REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_id INTEGER REFERENCES interviews(id) ON DELETE CASCADE,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          dedupe_key TEXT,
          is_read INTEGER NOT NULL DEFAULT 0,
          read_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(user_id, dedupe_key)
        );
        INSERT INTO schema_migrations (version)
        VALUES ('001_initial_schema'), ('002_interviews'), ('003_timezone_reminders_notifications');
      `);

      const u = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy.p2@example.com', '$2a$10$hash');
      const legacyUserId = Number(u.lastInsertRowid);

      const a = legacyDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(legacyUserId, 'Legacy Phase2 Co', 'Staff Engineer', 'Interviewing');
      const legacyAppId = Number(a.lastInsertRowid);

      legacyDb
        .prepare(
          `INSERT INTO interviews (user_id, application_id, interview_type, scheduled_date, scheduled_time)
           VALUES (?, ?, 'technical', '2026-12-30', '10:00')`
        )
        .run(legacyUserId, legacyAppId);

      legacyDb
        .prepare(
          `INSERT INTO reminders (user_id, application_id, reminder_type, title, due_at)
           VALUES (?, ?, 'follow_up', 'Legacy Reminder', '2026-12-31T03:30:00.000Z')`
        )
        .run(legacyUserId, legacyAppId);

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('004_documents'));

      const secondRun = runMigrations(legacyDb);
      assert.equal(secondRun.applied, false);
      assert.deepEqual(secondRun.appliedVersions, []);

      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM users').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM job_applications').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM interviews').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM reminders').get().c), 1);

      const docTables = legacyDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('documents', 'document_versions', 'application_documents') ORDER BY name")
        .all()
        .map((r) => r.name);
      assert.deepEqual(docTables, ['application_documents', 'document_versions', 'documents']);
    } finally {
      if (legacyDb.isOpen) {
        legacyDb.close();
      }
    }
  });

  it('requires authentication on /api/documents and /api/applications/:id/documents', async () => {
    for (const reqCall of [
      request(app).get('/api/documents'),
      request(app).post('/api/documents'),
      request(app).get('/api/documents/1'),
      request(app).patch('/api/documents/1').send({ name: 'test' }),
      request(app).post('/api/documents/1/default'),
      request(app).get('/api/documents/1/download'),
      request(app).delete('/api/documents/1'),
      request(app).get('/api/applications/1/documents'),
      request(app).post('/api/applications/1/documents').send({ document_id: 1 }),
      request(app).delete('/api/applications/1/documents/1'),
    ]) {
      const res = await reqCall;
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('uploads valid PDF, DOCX, TXT, and MD documents and returns metadata + versions', async () => {
    const pdfRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .field('name', 'Backend Resume PDF')
      .field('is_default', 'true')
      .field('version_note', 'Initial PDF')
      .attach('file', VALID_PDF_BUFFER, { filename: 'backend-resume.pdf', contentType: 'application/pdf' });

    assert.equal(pdfRes.status, 201);
    assert.equal(pdfRes.body.document.name, 'Backend Resume PDF');
    assert.equal(pdfRes.body.document.document_type, 'resume');
    assert.equal(pdfRes.body.document.is_default, true);
    assert.equal(pdfRes.body.document.current_version, 1);
    assert.equal(pdfRes.body.versions.length, 1);
    assert.equal(pdfRes.body.versions[0].original_filename, 'backend-resume.pdf');

    const docxRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .attach('file', VALID_DOCX_BUFFER, {
        filename: 'staff-resume.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
    assert.equal(docxRes.status, 201);
    assert.equal(docxRes.body.document.name, 'staff-resume');
    assert.equal(docxRes.body.document.is_default, false);

    const txtRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .field('name', 'General Cover Letter')
      .attach('file', VALID_TXT_BUFFER, { filename: 'cover.txt', contentType: 'text/plain' });
    assert.equal(txtRes.status, 201);
    assert.equal(txtRes.body.document.document_type, 'cover_letter');
    assert.equal(txtRes.body.document.is_default, false);

    const mdRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .field('name', 'Markdown Cover Letter')
      .attach('file', VALID_MD_BUFFER, { filename: 'cover.md', contentType: 'text/markdown' });
    assert.equal(mdRes.status, 201);

    const listRes = await request(app)
      .get('/api/documents?document_type=cover_letter&search=Markdown')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.documents.length, 1);
    assert.equal(listRes.body.documents[0].name, 'Markdown Cover Letter');
  });

  it('rejects spoofed, unsupported, null-byte, missing, and oversized (>5MB) uploads with 400 and zero orphan files', async () => {
    // 1. Missing file
    const missingFile = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume');
    assert.equal(missingFile.status, 400);
    assert.equal(missingFile.body.error.code, 'VALIDATION_ERROR');

    // 2. Spoofed .exe renamed to .pdf
    const spoofedPdf = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .attach('file', SPOOFED_EXE_AS_PDF, { filename: 'malware.pdf', contentType: 'application/pdf' });
    assert.equal(spoofedPdf.status, 400);
    assert.equal(spoofedPdf.body.error.code, 'VALIDATION_ERROR');

    // 3. Unsupported .js extension
    const unsupportedJs = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .attach('file', Buffer.from('console.log(1)'), {
        filename: 'script.js',
        contentType: 'application/javascript',
      });
    assert.equal(unsupportedJs.status, 400);
    assert.equal(unsupportedJs.body.error.code, 'VALIDATION_ERROR');

    // 4. Null bytes in .txt
    const nullByteTxt = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .attach('file', NULL_BYTE_TXT, { filename: 'notes.txt', contentType: 'text/plain' });
    assert.equal(nullByteTxt.status, 400);
    assert.equal(nullByteTxt.body.error.code, 'VALIDATION_ERROR');

    // 5. Invalid fields alongside a valid PDF file (tests controller orphan cleanup!)
    const badFieldsWithValidFile = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .field('is_default', 'true')
      .attach('file', VALID_PDF_BUFFER, { filename: 'cl.pdf', contentType: 'application/pdf' });
    assert.equal(badFieldsWithValidFile.status, 400);
    assert.equal(badFieldsWithValidFile.body.error.code, 'VALIDATION_ERROR');

    // 6. Oversized > 5 MB file -> MulterError LIMIT_FILE_SIZE mapped to 400 VALIDATION_ERROR
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x41);
    const oversizedRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .attach('file', oversizedBuffer, { filename: 'huge.txt', contentType: 'text/plain' });
    assert.equal(oversizedRes.status, 400);
    assert.equal(oversizedRes.body.error.code, 'VALIDATION_ERROR');
    assert.equal(oversizedRes.body.error.details[0].field, 'file');

    // Confirm zero orphan files remain in uploadDir
    const filesOnDisk = fs.readdirSync(uploadDir);
    assert.deepEqual(filesOnDisk, []);
  });

  it('handles atomic default resume switching, version increments, downloads, rename, and disk cleanup on delete', async () => {
    const res1 = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .field('name', 'Resume A')
      .field('is_default', 'true')
      .attach('file', VALID_PDF_BUFFER, { filename: 'resume-a-v1.pdf', contentType: 'application/pdf' });
    assert.equal(res1.status, 201);
    const docAId = res1.body.document.id;

    const res2 = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .field('name', 'Resume B')
      .attach('file', VALID_PDF_BUFFER, { filename: 'resume-b.pdf', contentType: 'application/pdf' });
    assert.equal(res2.status, 201);
    const docBId = res2.body.document.id;

    const coverRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .field('name', 'Cover C')
      .attach('file', VALID_TXT_BUFFER, { filename: 'cover-c.txt', contentType: 'text/plain' });
    assert.equal(coverRes.status, 201);
    const coverId = coverRes.body.document.id;

    // Cover letter cannot be set as default
    const coverDefault = await request(app)
      .post(`/api/documents/${coverId}/default`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(coverDefault.status, 400);
    assert.equal(coverDefault.body.error.code, 'VALIDATION_ERROR');

    // Atomically swap default resume from Resume A to Resume B
    const setDefB = await request(app)
      .post(`/api/documents/${docBId}/default`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(setDefB.status, 200);
    assert.equal(setDefB.body.document.is_default, true);

    const checkA = await request(app)
      .get(`/api/documents/${docAId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(checkA.body.document.is_default, false);

    // Rename Resume A
    const renameA = await request(app)
      .patch(`/api/documents/${docAId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ name: 'Resume A — Renamed' });
    assert.equal(renameA.status, 200);
    assert.equal(renameA.body.document.name, 'Resume A — Renamed');

    // Upload version 2 of Resume A
    const v2Res = await request(app)
      .post(`/api/documents/${docAId}/versions`)
      .set('Authorization', `Bearer ${userA.token}`)
      .field('version_note', 'Added systems project')
      .attach('file', VALID_PDF_V2_BUFFER, { filename: 'resume-a-v2.pdf', contentType: 'application/pdf' });
    assert.equal(v2Res.status, 201);
    assert.equal(v2Res.body.document.current_version, 2);
    assert.equal(v2Res.body.versions.length, 2);

    // Download v1 and latest (v2) with exact bytes & safe headers
    const dlV1 = await request(app)
      .get(`/api/documents/${docAId}/download?version=1`)
      .set('Authorization', `Bearer ${userA.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(dlV1.status, 200);
    assert.equal(dlV1.headers['x-content-type-options'], 'nosniff');
    assert.match(dlV1.headers['content-disposition'], /attachment; filename="resume-a-v1\.pdf"/);
    assert.deepEqual(dlV1.body, VALID_PDF_BUFFER);

    const dlLatest = await request(app)
      .get(`/api/documents/${docAId}/download`)
      .set('Authorization', `Bearer ${userA.token}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(dlLatest.status, 200);
    assert.match(dlLatest.headers['content-disposition'], /attachment; filename="resume-a-v2\.pdf"/);
    assert.deepEqual(dlLatest.body, VALID_PDF_V2_BUFFER);

    // Link Resume A to an application, verify deleting Resume A removes disk files and preserves application
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Northwind Labs',
        role_title: 'Staff Engineer',
        status: 'Applied',
        document_ids: [docAId],
      });
    assert.equal(appRes.status, 201);
    const appId = appRes.body.application.id;

    const filesBeforeDelete = fs.readdirSync(uploadDir);
    assert.equal(filesBeforeDelete.length, 4); // docA v1, docA v2, docB v1, cover v1

    const delDocA = await request(app)
      .delete(`/api/documents/${docAId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delDocA.status, 200);

    const filesAfterDelete = fs.readdirSync(uploadDir);
    assert.equal(filesAfterDelete.length, 2); // Only docB v1 and cover v1 remain

    const appAfterDocDelete = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(appAfterDocDelete.status, 200);
    assert.equal(appAfterDocDelete.body.application.company, 'Northwind Labs');
    assert.deepEqual(appAfterDocDelete.body.documents, []);
  });

  it('associates documents with applications, preserves links across version upgrades, and enforces cross-user 404 isolation', async () => {
    const docA1 = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'resume')
      .field('name', 'Primary Resume')
      .attach('file', VALID_PDF_BUFFER, { filename: 'primary.pdf', contentType: 'application/pdf' });
    const docA1Id = docA1.body.document.id;

    const docA2 = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('document_type', 'cover_letter')
      .field('name', 'Custom Cover')
      .attach('file', VALID_TXT_BUFFER, { filename: 'custom.txt', contentType: 'text/plain' });
    const docA2Id = docA2.body.document.id;

    const docB = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userB.token}`)
      .field('document_type', 'resume')
      .field('name', 'Bob Resume')
      .attach('file', VALID_PDF_BUFFER, { filename: 'bob.pdf', contentType: 'application/pdf' });
    const docBId = docB.body.document.id;

    // Create app with docA1Id
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Acme Corp',
        role_title: 'Platform Engineer',
        status: 'Applied',
        document_ids: [docA1Id],
      });
    assert.equal(appRes.status, 201);
    const appId = appRes.body.application.id;

    // GET /api/applications/:id includes documents
    let appDetail = await request(app)
      .get(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(appDetail.status, 200);
    assert.equal(appDetail.body.documents.length, 1);
    assert.equal(appDetail.body.documents[0].id, docA1Id);

    // Uploading v2 of docA1 preserves application link
    const v2 = await request(app)
      .post(`/api/documents/${docA1Id}/versions`)
      .set('Authorization', `Bearer ${userA.token}`)
      .attach('file', VALID_PDF_V2_BUFFER, { filename: 'primary-v2.pdf', contentType: 'application/pdf' });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.document.linkedApplicationsCount, 1);

    // Attach docA2 via POST /api/applications/:id/documents
    const attachRes = await request(app)
      .post(`/api/applications/${appId}/documents`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ document_id: docA2Id });
    assert.equal(attachRes.status, 201);
    assert.equal(attachRes.body.documents.length, 2);

    // Detach docA1 via DELETE /api/applications/:id/documents/:documentId
    const detachRes = await request(app)
      .delete(`/api/applications/${appId}/documents/${docA1Id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(detachRes.status, 200);
    assert.equal(detachRes.body.documents.length, 1);
    assert.equal(detachRes.body.documents[0].id, docA2Id);

    // Sync via PATCH /api/applications/:id with document_ids
    const patchSync = await request(app)
      .patch(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ document_ids: [docA1Id] });
    assert.equal(patchSync.status, 200);

    const listAppDocs = await request(app)
      .get(`/api/applications/${appId}/documents`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(listAppDocs.body.documents.length, 1);
    assert.equal(listAppDocs.body.documents[0].id, docA1Id);

    // Cross-user 404 isolation
    for (const reqCall of [
      request(app).get(`/api/documents/${docA1Id}`),
      request(app).patch(`/api/documents/${docA1Id}`).send({ name: 'hack' }),
      request(app).post(`/api/documents/${docA1Id}/default`),
      request(app).get(`/api/documents/${docA1Id}/download`),
      request(app).delete(`/api/documents/${docA1Id}`),
      request(app).get(`/api/applications/${appId}/documents`),
      request(app).post(`/api/applications/${appId}/documents`).send({ document_id: docBId }),
      request(app).delete(`/api/applications/${appId}/documents/${docA1Id}`),
      request(app).post('/api/applications').send({
        company: 'Sneaky',
        role_title: 'Engineer',
        document_ids: [docA1Id],
      }),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${userB.token}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }
  });
});
