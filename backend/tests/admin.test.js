import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-admin-rbac-12345';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { provisionAdminUser } = await import('../src/db/provisionAdmin.js');
const { createApp } = await import('../src/app.js');
const { updateUserStatus, updateUserRole, deleteUserAccount } = await import(
  '../src/services/adminService.js'
);

const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n', 'utf8');

let activeEmailTransport;

async function registerUser(app, email, name = 'Candidate User', extra = {}) {
  return registerAndVerifyUser(app, activeEmailTransport, {
    name,
    email,
    password: 'StrongPassword123',
    ...extra,
  });
}

async function loginUserApi(app, email, password = 'StrongPassword123') {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('Phase 5 Migration, RBAC, Admin Provisioning & Admin Dashboard (/api/admin)', () => {
  let db;
  let uploadDir;
  let app;

  beforeEach(() => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-qa-admin-'));
    db = initDatabase(':memory:');
    activeEmailTransport = createMockEmailTransport();
    app = createApp({ db, uploadDir, emailTransport: activeEmailTransport });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
    if (uploadDir) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  it('non-destructively migrates a seeded Phases 0-4 database to 006_admin_rbac with default candidate/active values', () => {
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
          contact_id INTEGER,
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
          contact_id INTEGER,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          dedupe_key TEXT,
          is_read INTEGER NOT NULL DEFAULT 0,
          read_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(user_id, dedupe_key)
        );
        CREATE TABLE documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          document_type TEXT NOT NULL,
          is_default INTEGER NOT NULL DEFAULT 0,
          current_version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE document_versions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          version_number INTEGER NOT NULL,
          original_filename TEXT NOT NULL,
          stored_filename TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          version_note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE application_documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          linked_version INTEGER,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE recruiter_contacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          company TEXT NOT NULL,
          designation TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          linkedin_url TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'active',
          next_follow_up_date TEXT,
          last_contacted_at TEXT,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE recruiter_interactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
          application_id INTEGER REFERENCES job_applications(id) ON DELETE SET NULL,
          interaction_type TEXT NOT NULL,
          summary TEXT NOT NULL,
          notes TEXT NOT NULL DEFAULT '',
          interaction_date TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE application_contacts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          contact_id INTEGER NOT NULL REFERENCES recruiter_contacts(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        INSERT INTO schema_migrations (version)
        VALUES ('001_initial_schema'), ('002_interviews'), ('003_timezone_reminders_notifications'), ('004_documents'), ('005_recruiter_contacts');
      `);

      const u = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy Candidate', 'legacy.p4@example.com', '$2a$10$hash');
      const legacyUserId = Number(u.lastInsertRowid);

      legacyDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(legacyUserId, 'Legacy Phase4 Co', 'Engineer', 'Applied');

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('006_admin_rbac'));

      const secondRun = runMigrations(legacyDb);
      assert.equal(secondRun.applied, false);
      assert.deepEqual(secondRun.appliedVersions, []);

      const migratedUser = legacyDb
        .prepare('SELECT id, role, account_status FROM users WHERE id = ?')
        .get(legacyUserId);
      assert.equal(migratedUser.role, 'candidate');
      assert.equal(migratedUser.account_status, 'active');

      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM job_applications').get().c), 1);
      const auditExists = legacyDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'admin_audit_logs'")
        .get();
      assert.ok(auditExists);
    } finally {
      if (legacyDb.isOpen) {
        legacyDb.close();
      }
    }
  });

  it('locks public registration to candidate/active and provisions admins explicitly with audit logs', async () => {
    const attemptElevate = await registerUser(app, 'sneaky@example.com', 'Sneaky User', {
      role: 'admin',
      account_status: 'suspended',
    });
    assert.equal(attemptElevate.user.role, 'candidate');
    assert.equal(attemptElevate.user.account_status, 'active');

    // Explicit provisionAdminUser creates a new admin and logs PROVISION_ADMIN
    const createdAdmin = await provisionAdminUser(db, {
      email: 'root.admin@example.com',
      password: 'AdminPassword123',
      name: 'Root Admin',
    });
    assert.equal(createdAdmin.created, true);
    assert.equal(createdAdmin.user.role, 'admin');
    assert.equal(createdAdmin.user.account_status, 'active');
    assert.equal(createdAdmin.user.password_hash, undefined);
    assert.equal(createdAdmin.auditLog.action, 'PROVISION_ADMIN');

    // Explicit provisionAdminUser also promotes an existing candidate
    const promoted = await provisionAdminUser(db, {
      email: 'sneaky@example.com',
      password: 'UpdatedPassword123',
      name: 'Promoted User',
    });
    assert.equal(promoted.created, false);
    assert.equal(promoted.user.role, 'admin');
    assert.equal(promoted.auditLog.action, 'PROVISION_ADMIN');
  });

  it('enforces 401 unauthenticated and 403 FORBIDDEN for candidates on all /api/admin routes', async () => {
    const cand = await registerUser(app, 'cand@example.com', 'Candidate');

    for (const reqCall of [
      request(app).get('/api/admin/stats'),
      request(app).get('/api/admin/users'),
      request(app).patch('/api/admin/users/1/status').send({ account_status: 'suspended' }),
      request(app).patch('/api/admin/users/1/role').send({ role: 'admin' }),
      request(app).delete('/api/admin/users/1'),
      request(app).get('/api/admin/audit-logs'),
    ]) {
      const unauthRes = await reqCall;
      assert.equal(unauthRes.status, 401);
      assert.equal(unauthRes.body.error.code, 'UNAUTHORIZED');
    }

    for (const reqCall of [
      request(app).get('/api/admin/stats'),
      request(app).get('/api/admin/users'),
      request(app).patch('/api/admin/users/1/status').send({ account_status: 'suspended' }),
      request(app).patch('/api/admin/users/1/role').send({ role: 'admin' }),
      request(app).delete('/api/admin/users/1'),
      request(app).get('/api/admin/audit-logs'),
    ]) {
      const forbiddenRes = await reqCall.set('Authorization', `Bearer ${cand.token}`);
      assert.equal(forbiddenRes.status, 403);
      assert.equal(forbiddenRes.body.error.code, 'FORBIDDEN');
    }
  });

  it('returns privacy-safe platform stats and user activity counts without leaking private candidate data', async () => {
    const adminProv = await provisionAdminUser(db, {
      email: 'admin@example.com',
      password: 'AdminPassword123',
      name: 'Platform Admin',
    });
    const adminLogin = await loginUserApi(app, 'admin@example.com', 'AdminPassword123');
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.token;

    const cand = await registerUser(app, 'alice.privacy@example.com', 'Alice Privacy');

    // Candidate creates private application notes, interview questions/feedback, document, and contact email/phone
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${cand.token}`)
      .send({
        company: 'Secret Co',
        role_title: 'Staff Engineer',
        status: 'Interviewing',
        notes: 'SUPER_SECRET_APPLICATION_NOTES',
      });
    assert.equal(appRes.status, 201);

    await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${cand.token}`)
      .send({
        application_id: appRes.body.application.id,
        interview_type: 'technical',
        scheduled_date: '2026-12-28',
        scheduled_time: '14:00',
        questions: 'PRIVATE_INTERVIEW_QUESTIONS',
        feedback: 'PRIVATE_INTERVIEW_FEEDBACK',
      });

    await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${cand.token}`)
      .field('document_type', 'resume')
      .field('name', 'PRIVATE_RESUME_TITLE')
      .attach('file', VALID_PDF_BUFFER, { filename: 'private-resume.pdf', contentType: 'application/pdf' });

    await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${cand.token}`)
      .send({
        name: 'Private Recruiter',
        company: 'Secret Co',
        email: 'PRIVATE_RECRUITER_EMAIL@secret.example',
        phone: '999-888-7777',
      });

    const statsRes = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.stats.totalUsers, 2);
    assert.equal(statsRes.body.stats.adminUsers, 1);
    assert.equal(statsRes.body.stats.candidateUsers, 1);
    assert.equal(statsRes.body.stats.totalApplications, 1);
    assert.equal(statsRes.body.stats.applicationsByStatus.Interviewing, 1);
    assert.equal(statsRes.body.stats.totalInterviews, 1);
    assert.equal(statsRes.body.stats.totalDocuments, 1);
    assert.equal(statsRes.body.stats.totalContacts, 1);

    const usersRes = await request(app)
      .get('/api/admin/users?search=Alice')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(usersRes.status, 200);
    assert.equal(usersRes.body.users.length, 1);
    const aliceRow = usersRes.body.users[0];
    assert.equal(aliceRow.applicationsCount, 1);
    assert.equal(aliceRow.interviewsCount, 1);
    assert.equal(aliceRow.contactsCount, 1);
    assert.ok(aliceRow.lastActivityAt);
    assert.equal(aliceRow.password_hash, undefined);

    // Confirm zero private candidate data leaked anywhere in admin responses
    const serialized = JSON.stringify({ stats: statsRes.body, users: usersRes.body });
    assert.ok(!serialized.includes('password_hash'));
    assert.ok(!serialized.includes('SUPER_SECRET_APPLICATION_NOTES'));
    assert.ok(!serialized.includes('PRIVATE_INTERVIEW_QUESTIONS'));
    assert.ok(!serialized.includes('PRIVATE_INTERVIEW_FEEDBACK'));
    assert.ok(!serialized.includes('PRIVATE_RESUME_TITLE'));
    assert.ok(!serialized.includes('PRIVATE_RECRUITER_EMAIL'));
    assert.ok(!serialized.includes('999-888-7777'));
  });

  it('enforces self-protection and last-active-admin 409 CONFLICT rules, blocks suspended users, and cleans up deleted user files', async () => {
    const admin1 = await provisionAdminUser(db, {
      email: 'admin1@example.com',
      password: 'AdminPassword123',
      name: 'Admin One',
    });
    const admin1Login = await loginUserApi(app, 'admin1@example.com', 'AdminPassword123');
    const admin1Token = admin1Login.body.token;

    const cand = await registerUser(app, 'target.user@example.com', 'Target Candidate');

    // Candidate uploads a PDF file so we can verify disk cleanup on user deletion
    const uploadRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${cand.token}`)
      .field('document_type', 'resume')
      .attach('file', VALID_PDF_BUFFER, { filename: 'target-resume.pdf', contentType: 'application/pdf' });
    assert.equal(uploadRes.status, 201);
    assert.equal(fs.readdirSync(uploadDir).length, 1);

    // 1. Self-protection: Admin cannot suspend, demote, or delete themselves
    for (const reqCall of [
      request(app).patch(`/api/admin/users/${admin1.user.id}/status`).send({ account_status: 'suspended' }),
      request(app).patch(`/api/admin/users/${admin1.user.id}/role`).send({ role: 'candidate' }),
      request(app).delete(`/api/admin/users/${admin1.user.id}`),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${admin1Token}`);
      assert.equal(res.status, 409);
      assert.equal(res.body.error.code, 'CONFLICT');
    }

    // 2. Last-active-admin protection when targeted by another actor
    assert.throws(
      () => updateUserStatus(db, cand.user.id, admin1.user.id, { account_status: 'suspended' }),
      (err) => err.statusCode === 409 && err.code === 'CONFLICT'
    );
    assert.throws(
      () => updateUserRole(db, cand.user.id, admin1.user.id, { role: 'candidate' }),
      (err) => err.statusCode === 409 && err.code === 'CONFLICT'
    );
    assert.throws(
      () => deleteUserAccount(db, cand.user.id, admin1.user.id, uploadDir),
      (err) => err.statusCode === 409 && err.code === 'CONFLICT'
    );

    // 3. Suspend candidate -> blocks BOTH existing JWT and new login with 403 ACCOUNT_SUSPENDED
    const suspendRes = await request(app)
      .patch(`/api/admin/users/${cand.user.id}/status`)
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ account_status: 'suspended', reason: 'Policy check' });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.body.user.account_status, 'suspended');
    assert.equal(suspendRes.body.auditLog.action, 'SUSPEND_USER');

    const blockedExistingJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${cand.token}`);
    assert.equal(blockedExistingJwt.status, 403);
    assert.equal(blockedExistingJwt.body.error.code, 'ACCOUNT_SUSPENDED');

    const blockedLogin = await loginUserApi(app, 'target.user@example.com', 'StrongPassword123');
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.error.code, 'ACCOUNT_SUSPENDED');

    // Reactivate candidate -> restores access
    const activateRes = await request(app)
      .patch(`/api/admin/users/${cand.user.id}/status`)
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ account_status: 'active', reason: 'Cleared review' });
    assert.equal(activateRes.status, 200);
    assert.equal(activateRes.body.auditLog.action, 'ACTIVATE_USER');

    const restoredMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${cand.token}`);
    assert.equal(restoredMe.status, 200);

    // 4. Promote candidate -> admin, then demote back -> candidate
    const promoteRes = await request(app)
      .patch(`/api/admin/users/${cand.user.id}/role`)
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ role: 'admin' });
    assert.equal(promoteRes.status, 200);
    assert.equal(promoteRes.body.user.role, 'admin');
    assert.equal(promoteRes.body.auditLog.action, 'PROMOTE_USER');

    const demoteRes = await request(app)
      .patch(`/api/admin/users/${cand.user.id}/role`)
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ role: 'candidate' });
    assert.equal(demoteRes.status, 200);
    assert.equal(demoteRes.body.user.role, 'candidate');
    assert.equal(demoteRes.body.auditLog.action, 'DEMOTE_USER');

    // 5. Delete candidate -> removes DB rows, deletes disk file, and preserves DELETE_USER audit log
    const delRes = await request(app)
      .delete(`/api/admin/users/${cand.user.id}`)
      .set('Authorization', `Bearer ${admin1Token}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.id, cand.user.id);
    assert.equal(delRes.body.auditLog.action, 'DELETE_USER');
    assert.equal(delRes.body.auditLog.target_email, 'target.user@example.com');
    assert.deepEqual(fs.readdirSync(uploadDir), []);

    // Audit logs endpoint lists all recorded actions
    const logsRes = await request(app)
      .get('/api/admin/audit-logs?action=DELETE_USER')
      .set('Authorization', `Bearer ${admin1Token}`);
    assert.equal(logsRes.status, 200);
    assert.equal(logsRes.body.logs.length, 1);
    assert.equal(logsRes.body.logs[0].target_email, 'target.user@example.com');
  });
});

