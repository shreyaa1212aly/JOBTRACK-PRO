import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-suite-12345';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { seedDemoData } = await import('../src/db/seedDemo.js');
const { signToken, loginUser, verifyEmailCode } = await import('../src/services/authService.js');
const { createApp } = await import('../src/app.js');

describe('Auth, Email Verification & Health API (/api/health, /api/auth)', () => {
  let db;
  let emailTransport;
  let app;

  beforeEach(() => {
    db = initDatabase(':memory:');
    emailTransport = createMockEmailTransport();
    app = createApp({ db, emailTransport });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('GET /api/health returns connected status and timestamp', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'connected');
    assert.ok(typeof res.body.timestamp === 'string');
  });

  it('unknown API route returns 404 in standard error format', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(typeof res.body.error.message === 'string');
    assert.ok(Array.isArray(res.body.error.details));
  });

  it('registers a new unverified user, sends OTP, verifies email, normalizes email, never exposes password_hash, and blocks duplicates', async () => {
    const registerRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Rivera',
      email: 'Alex.Rivera@Example.com',
      password: 'StrongPassword123',
      target_role: 'Full-Stack Engineer',
      location: 'Seattle, WA',
    });

    assert.equal(registerRes.status, 201);
    assert.equal(registerRes.body.requiresVerification, true);
    assert.equal(registerRes.body.emailSent, true);
    assert.equal(registerRes.body.token, undefined);
    assert.equal(registerRes.body.user.email, 'alex.rivera@example.com');
    assert.equal(registerRes.body.user.email_verified, false);
    assert.equal(registerRes.body.user.name, 'Alex Rivera');
    assert.equal(registerRes.body.user.target_role, 'Full-Stack Engineer');
    assert.equal(registerRes.body.user.location, 'Seattle, WA');
    assert.equal(registerRes.body.user.password_hash, undefined);

    // Unverified account cannot log in
    const unverifiedLogin = await request(app).post('/api/auth/login').send({
      email: 'alex.rivera@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.body.error.code, 'EMAIL_NOT_VERIFIED');

    // Verify with real 6-digit OTP from email
    const otp = emailTransport.getLatestCode('alex.rivera@example.com');
    assert.ok(otp);
    const verifyRes = await request(app).post('/api/auth/verify-email').send({
      email: 'Alex.Rivera@Example.com',
      code: otp,
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.body.token);
    assert.equal(verifyRes.body.user.email_verified, true);
    assert.ok(verifyRes.body.user.email_verified_at);

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Duplicate',
      email: 'alex.rivera@example.com',
      password: 'AnotherPassword123',
    });

    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'CONFLICT');
  });

  it('returns 400 VALIDATION_ERROR with field details for invalid registration data', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
    const fields = res.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('name'));
    assert.ok(fields.includes('email'));
    assert.ok(fields.includes('password'));
  });

  it('logs in with valid credentials and rejects wrong password or unknown email', async () => {
    await registerAndVerifyUser(app, emailTransport, {
      name: 'Jordan Lee',
      email: 'jordan@example.com',
      password: 'ValidPassword123',
    });

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'jordan@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badPass.status, 401);
    assert.equal(badPass.body.error.code, 'UNAUTHORIZED');

    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'ValidPassword123',
    });
    assert.equal(unknownEmail.status, 401);
    assert.equal(unknownEmail.body.error.code, 'UNAUTHORIZED');

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'JORDAN@example.com',
      password: 'ValidPassword123',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.email, 'jordan@example.com');
    assert.equal(loginRes.body.user.password_hash, undefined);
  });

  it('protects /api/auth/me and returns current user for valid Bearer token', async () => {
    const noToken = await request(app).get('/api/auth/me');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.body.error.code, 'UNAUTHORIZED');

    const badHeader = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Token abc');
    assert.equal(badHeader.status, 401);

    const invalidJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(invalidJwt.status, 401);

    const reg = await registerAndVerifyUser(app, emailTransport, {
      name: 'Taylor Kim',
      email: 'taylor@example.com',
      password: 'Password123!',
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.token}`);

    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.id, reg.user.id);
    assert.equal(meRes.body.user.email, 'taylor@example.com');
    assert.equal(meRes.body.user.password_hash, undefined);
  });

  it('updates profile fields and validates empty profile payloads', async () => {
    const { token } = await registerAndVerifyUser(app, emailTransport, {
      name: 'Morgan Cho',
      email: 'morgan@example.com',
      password: 'Password123!',
    });

    const emptyUpdate = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    assert.equal(emptyUpdate.status, 400);
    assert.equal(emptyUpdate.body.error.code, 'VALIDATION_ERROR');

    const updated = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Morgan P. Cho',
        target_role: 'Staff Backend Engineer',
        location: 'Austin, TX',
      });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.name, 'Morgan P. Cho');
    assert.equal(updated.body.user.target_role, 'Staff Backend Engineer');
    assert.equal(updated.body.user.location, 'Austin, TX');
    assert.equal(updated.body.user.password_hash, undefined);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.target_role, 'Staff Backend Engineer');
  });

  it('changes password, enforces current password verification, and supports logout', async () => {
    const { token } = await registerAndVerifyUser(app, emailTransport, {
      name: 'Casey Patel',
      email: 'casey@example.com',
      password: 'OldPassword123',
    });

    const wrongCurrent = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'WrongPassword123',
        new_password: 'NewPassword456',
      });
    assert.equal(wrongCurrent.status, 401);
    assert.equal(wrongCurrent.body.error.code, 'UNAUTHORIZED');

    const weakNew = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'OldPassword123',
        new_password: 'short',
      });
    assert.equal(weakNew.status, 400);
    assert.equal(weakNew.body.error.code, 'VALIDATION_ERROR');

    const changed = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'OldPassword123',
        new_password: 'NewPassword456',
      });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.message, 'Password updated successfully');

    const oldLogin = await request(app).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: 'OldPassword123',
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: 'NewPassword456',
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.body.token);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${newLogin.body.token}`);
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.body.message, 'Logged out successfully');
  });

  it('normalizes trailing slashes in CORS_ORIGIN, exposes Content-Disposition, and blocks wildcard with credentials', async () => {
    const multiOriginApp = createApp({
      db,
      corsOrigin: 'https://job-track-pro.vercel.app/, https://preview.vercel.app',
    });

    const allowedRes = await request(multiOriginApp)
      .get('/api/health')
      .set('Origin', 'https://job-track-pro.vercel.app');
    assert.equal(allowedRes.status, 200);
    assert.equal(
      allowedRes.headers['access-control-allow-origin'],
      'https://job-track-pro.vercel.app'
    );
    assert.equal(allowedRes.headers['access-control-allow-credentials'], 'true');
    assert.equal(allowedRes.headers['access-control-expose-headers'], 'Content-Disposition');

    const disallowedRes = await request(multiOriginApp)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    assert.equal(disallowedRes.status, 200);
    assert.equal(disallowedRes.headers['access-control-allow-origin'], undefined);

    const wildcardApp = createApp({ db, corsOrigin: '*' });
    const wildcardRes = await request(wildcardApp)
      .get('/api/health')
      .set('Origin', 'https://any.example.com');
    assert.equal(wildcardRes.status, 200);
    assert.equal(wildcardRes.headers['access-control-allow-origin'], undefined);
  });

  it('fails closed with 503 EMAIL_SERVICE_NOT_CONFIGURED and rolls back registration when SMTP is missing', async () => {
    const prevHost = process.env.SMTP_HOST;
    process.env.SMTP_HOST = '';
    try {
      const unconfiguredApp = createApp({ db });
      const statusRes = await request(unconfiguredApp).get('/api/auth/email-status');
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.body.configured, false);

      const regRes = await request(unconfiguredApp).post('/api/auth/register').send({
        name: 'No Smtp User',
        email: 'nosmtp@example.com',
        password: 'StrongPassword123',
      });
      assert.equal(regRes.status, 503);
      assert.equal(regRes.body.error.code, 'EMAIL_SERVICE_NOT_CONFIGURED');

      const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get('nosmtp@example.com');
      assert.equal(userRow, undefined);
    } finally {
      if (prevHost === undefined) {
        delete process.env.SMTP_HOST;
      } else {
        process.env.SMTP_HOST = prevHost;
      }
    }
  });

  it('rejects invalid, expired, and brute-forced verification codes and supports resend cooldown', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Verify Edge',
      email: 'verify.edge@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regRes.status, 201);
    const firstCode = emailTransport.getLatestCode('verify.edge@example.com');
    assert.ok(firstCode);

    // Resend immediately hits cooldown 429
    const earlyResend = await request(app).post('/api/auth/resend-verification').send({
      email: 'verify.edge@example.com',
    });
    assert.equal(earlyResend.status, 429);
    assert.equal(earlyResend.body.error.code, 'VERIFICATION_COOLDOWN');

    // Wrong code decrements attempts
    const wrongCode = firstCode === '000000' ? '999999' : '000000';
    const badAttempt = await request(app).post('/api/auth/verify-email').send({
      email: 'verify.edge@example.com',
      code: wrongCode,
    });
    assert.equal(badAttempt.status, 400);
    assert.equal(badAttempt.body.error.code, 'INVALID_VERIFICATION_CODE');

    // Simulate expired OTP
    db.prepare(
      `UPDATE email_verifications
       SET expires_at = '2020-01-01T00:00:00.000Z',
           created_at = '2020-01-01T00:00:00.000Z'
       WHERE email = 'verify.edge@example.com'`
    ).run();

    const expiredAttempt = await request(app).post('/api/auth/verify-email').send({
      email: 'verify.edge@example.com',
      code: firstCode,
    });
    assert.equal(expiredAttempt.status, 410);
    assert.equal(expiredAttempt.body.error.code, 'VERIFICATION_CODE_EXPIRED');

    // Resend after cooldown generates a new code and invalidates the old code
    const resendRes = await request(app).post('/api/auth/resend-verification').send({
      email: 'verify.edge@example.com',
    });
    assert.equal(resendRes.status, 200);
    assert.equal(resendRes.body.emailSent, true);
    const secondCode = emailTransport.getLatestCode('verify.edge@example.com');
    assert.ok(secondCode);

    // Exhaust max attempts (5)
    const badSecond = secondCode === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i += 1) {
      const failRes = await request(app).post('/api/auth/verify-email').send({
        email: 'verify.edge@example.com',
        code: badSecond,
      });
      assert.equal(failRes.status, 400);
    }
    const lockedRes = await request(app).post('/api/auth/verify-email').send({
      email: 'verify.edge@example.com',
      code: secondCode,
    });
    assert.equal(lockedRes.status, 429);
    assert.equal(lockedRes.body.error.code, 'VERIFICATION_ATTEMPTS_EXCEEDED');
  });

  it('non-destructively migrates pre-007 users to email_verified=0, blocks protected routes, and verifies on next login', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-mig007-'));
    const tempDbPath = path.join(tempDir, 'legacy-006.db');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(tempDbPath);
      legacyDb.exec('PRAGMA foreign_keys = ON;');
      // Create a 006-era database without email_verified or email_verifications
      legacyDb.exec(`
        CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          target_role TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
          role TEXT NOT NULL DEFAULT 'candidate',
          account_status TEXT NOT NULL DEFAULT 'active',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
      for (const ver of [
        '001_initial_schema',
        '002_interviews',
        '003_timezone_reminders_notifications',
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
      ]) {
        legacyDb.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(ver);
      }

      // Insert legacy user with a bcrypt hash for "LegacyPass123"
      const bcrypt = (await import('bcryptjs')).default;
      const hash = await bcrypt.hash('LegacyPass123', 10);
      const insertUser = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy@example.com', hash);
      const legacyUserId = Number(insertUser.lastInsertRowid);

      const migResult = runMigrations(legacyDb);
      assert.ok(migResult.appliedVersions.includes('007_email_verification'));
      // Running twice is idempotent
      const migResult2 = runMigrations(legacyDb);
      assert.equal(migResult2.applied, false);

      const migratedRow = legacyDb
        .prepare('SELECT id, email, email_verified, email_verified_at FROM users WHERE id = ?')
        .get(legacyUserId);
      assert.equal(migratedRow.email_verified, 0);
      assert.equal(migratedRow.email_verified_at, null);

      const migTransport = createMockEmailTransport();
      const migApp = createApp({ db: legacyDb, emailTransport: migTransport });

      // Existing pre-migration JWT must be blocked on protected routes until verified
      const preMigrationToken = jwt.sign(
        { sub: legacyUserId, email: 'legacy@example.com', tv: 1 },
        process.env.JWT_SECRET,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      const blockedMe = await request(migApp)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${preMigrationToken}`);
      assert.equal(blockedMe.status, 403);
      assert.equal(blockedMe.body.error.code, 'EMAIL_NOT_VERIFIED');

      // Login triggers verification challenge & sends OTP
      const loginChallenge = await request(migApp).post('/api/auth/login').send({
        email: 'legacy@example.com',
        password: 'LegacyPass123',
      });
      assert.equal(loginChallenge.status, 403);
      assert.equal(loginChallenge.body.error.code, 'EMAIL_NOT_VERIFIED');
      assert.equal(loginChallenge.body.error.details[0].verificationSent, true);

      const otp = migTransport.getLatestCode('legacy@example.com');
      assert.ok(otp);

      const verifyRes = await request(migApp).post('/api/auth/verify-email').send({
        email: 'legacy@example.com',
        code: otp,
      });
      assert.equal(verifyRes.status, 200);
      assert.ok(verifyRes.body.token);

      const unlockedMe = await request(migApp)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${verifyRes.body.token}`);
      assert.equal(unlockedMe.status, 200);
      assert.equal(unlockedMe.body.user.email_verified, true);
    } finally {
      if (legacyDb && legacyDb.isOpen) legacyDb.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('handles demo seeding explicitly without creating a runtime verification bypass', async () => {
    const tempUpload = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-demo-seed-'));
    try {
      await seedDemoData(db, tempUpload);
      const demoLogin = await request(app).post('/api/auth/login').send({
        email: 'demo.candidate@jobtrack.local',
        password: process.env.DEMO_CANDIDATE_PASSWORD || 'DemoTrack#2026',
      });
      assert.equal(demoLogin.status, 200);
      assert.equal(demoLogin.body.user.email_verified, true);

      // Registering a .local email via HTTP still enforces verification (no runtime bypass!)
      const regLocal = await request(app).post('/api/auth/register').send({
        name: 'Fake Local',
        email: 'spoof.candidate@jobtrack.local',
        password: 'StrongPassword123',
      });
      assert.equal(regLocal.status, 201);
      assert.equal(regLocal.body.user.email_verified, false);
      assert.equal(regLocal.body.token, undefined);
    } finally {
      fs.rmSync(tempUpload, { recursive: true, force: true });
    }
  });

  it('dispatches SMTP emails strictly outside SQLite write transactions during register, unverified login, and resend', async () => {
    const innerTransport = createMockEmailTransport();
    const txStates = [];
    const spyTransport = {
      name: 'tx-spy',
      isConfigured: () => true,
      verifyConnection: async () => true,
      sendMail: async (message) => {
        txStates.push(db.isTransaction);
        return innerTransport.sendMail(message);
      },
    };
    const spyApp = createApp({ db, emailTransport: spyTransport });

    // 1. Registration SMTP send must run after SQLite transaction commits
    const regRes = await request(spyApp).post('/api/auth/register').send({
      name: 'Tx Spy User',
      email: 'tx-spy@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regRes.status, 201);
    assert.deepEqual(txStates, [false]);

    // 2. Unverified login resend after cooldown expires must also run outside transaction
    db.prepare(
      "UPDATE email_verifications SET created_at = datetime('now', '-120 seconds') WHERE email = ?"
    ).run('tx-spy@example.com');
    const loginRes = await request(spyApp).post('/api/auth/login').send({
      email: 'tx-spy@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(loginRes.status, 403);
    assert.equal(loginRes.body.error.code, 'EMAIL_NOT_VERIFIED');
    assert.deepEqual(txStates, [false, false]);

    // 3. Explicit resend after cooldown expires must also run outside transaction
    db.prepare(
      "UPDATE email_verifications SET created_at = datetime('now', '-120 seconds') WHERE email = ?"
    ).run('tx-spy@example.com');
    const resendRes = await request(spyApp).post('/api/auth/resend-verification').send({
      email: 'tx-spy@example.com',
    });
    assert.equal(resendRes.status, 200);
    assert.deepEqual(txStates, [false, false, false]);

    // Latest OTP verifies cleanly
    const verifyRes = await request(spyApp).post('/api/auth/verify-email').send({
      email: 'tx-spy@example.com',
      code: innerTransport.getLatestCode('tx-spy@example.com'),
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.body.token);
  });

  it('cleans up failed register record and unsent resend OTP when SMTP delivery fails', async () => {
    const workingTransport = createMockEmailTransport();
    let shouldFail = true;
    const flakyTransport = {
      name: 'flaky-smtp',
      isConfigured: () => true,
      verifyConnection: async () => true,
      sendMail: async (message) => {
        if (shouldFail) {
          throw new Error('SMTP connection timed out');
        }
        return workingTransport.sendMail(message);
      },
    };
    const flakyApp = createApp({ db, emailTransport: flakyTransport });

    // Registration fails closed with 502 and leaves zero orphaned user/OTP rows
    const regFail = await request(flakyApp).post('/api/auth/register').send({
      name: 'Flaky User',
      email: 'flaky@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regFail.status, 502);
    assert.equal(regFail.body.error.code, 'EMAIL_DELIVERY_FAILED');
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM users WHERE email = ?').get('flaky@example.com').count,
      0
    );
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM email_verifications WHERE email = ?').get('flaky@example.com').count,
      0
    );

    // Retry registration once SMTP recovers -> succeeds cleanly with 201 (no 409 conflict)
    shouldFail = false;
    const regOk = await request(flakyApp).post('/api/auth/register').send({
      name: 'Flaky User',
      email: 'flaky@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regOk.status, 201);

    // Expire cooldown, fail SMTP on resend, then recover -> retry resend is not falsely blocked by cooldown
    db.prepare(
      "UPDATE email_verifications SET created_at = datetime('now', '-120 seconds') WHERE email = ?"
    ).run('flaky@example.com');
    shouldFail = true;
    const resendFail = await request(flakyApp).post('/api/auth/resend-verification').send({
      email: 'flaky@example.com',
    });
    assert.equal(resendFail.status, 502);
    assert.equal(resendFail.body.error.code, 'EMAIL_DELIVERY_FAILED');

    shouldFail = false;
    const resendRetry = await request(flakyApp).post('/api/auth/resend-verification').send({
      email: 'flaky@example.com',
    });
    assert.equal(resendRetry.status, 200);

    const verifyOk = await request(flakyApp).post('/api/auth/verify-email').send({
      email: 'flaky@example.com',
      code: workingTransport.getLatestCode('flaky@example.com'),
    });
    assert.equal(verifyOk.status, 200);
    assert.ok(verifyOk.body.token);
  });

  it('configures render.yaml with EMAIL_ENABLED enabled and SMTP declarations without secrets', () => {
    const renderYamlPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../render.yaml');
    const content = fs.readFileSync(renderYamlPath, 'utf8');

    assert.match(content, /- key:\s*EMAIL_ENABLED\s*\r?\n\s*value:\s*"?true"?/);
    assert.doesNotMatch(content, /- key:\s*EMAIL_ENABLED\s*\r?\n\s*value:\s*"?false"?/);

    for (const key of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
      assert.match(content, new RegExp(`- key:\\s*${key}\\b`), `render.yaml should declare ${key}`);
    }
    for (const secretKey of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
      assert.match(
        content,
        new RegExp(`- key:\\s*${secretKey}\\s*\\r?\\n\\s*sync:\\s*false`),
        `${secretKey} in render.yaml should use sync: false without hardcoded value`
      );
    }
  });

  it('never deletes a verified user when an in-flight registration SMTP delivery rejects after verification', async () => {
    let capturedCode = '';
    let markSendStarted;
    const sendStarted = new Promise((resolve) => {
      markSendStarted = resolve;
    });
    let rejectSend;

    const raceTransport = {
      name: 'late-reject-smtp',
      isConfigured: () => true,
      verifyConnection: async () => true,
      sendMail: async (message) => {
        const match = String(message.text || '').match(/\b(\d{6})\b/);
        capturedCode = match ? match[1] : '';
        markSendStarted();
        return new Promise((_resolve, reject) => {
          rejectSend = reject;
        });
      },
    };
    const raceApp = createApp({ db, emailTransport: raceTransport });

    // Start registration request immediately (.then triggers Supertest execution); pauses on suspended SMTP sendMail
    const regPromise = request(raceApp)
      .post('/api/auth/register')
      .send({
        name: 'Race Verified User',
        email: 'verified-race@example.com',
        password: 'StrongPassword123',
      })
      .then((res) => res);

    await sendStarted;
    assert.match(capturedCode, /^\d{6}$/);

    // Verify email while SMTP call is still pending
    const verifyRes = await request(raceApp).post('/api/auth/verify-email').send({
      email: 'verified-race@example.com',
      code: capturedCode,
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.user.email_verified, true);

    // Now reject the stale SMTP delivery
    rejectSend(new Error('Late SMTP socket disconnect'));
    const regRes = await regPromise;
    assert.equal(regRes.status, 502);

    // Compensating cleanup MUST preserve the verified user
    const dbUser = db
      .prepare('SELECT id, email, email_verified FROM users WHERE email = ?')
      .get('verified-race@example.com');
    assert.ok(dbUser);
    assert.equal(dbUser.email_verified, 1);

    const loginOk = await request(raceApp).post('/api/auth/login').send({
      email: 'verified-race@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(loginOk.status, 200);
    assert.ok(loginOk.body.token);
  });

  it('preserves previously active unexpired OTP when resend SMTP delivery fails', async () => {
    const innerTransport = createMockEmailTransport();
    let failResend = false;
    const toggleTransport = {
      name: 'toggle-smtp',
      isConfigured: () => true,
      verifyConnection: async () => true,
      sendMail: async (message) => {
        if (failResend) {
          throw new Error('Temporary SMTP failure on resend');
        }
        return innerTransport.sendMail(message);
      },
    };
    const toggleApp = createApp({ db, emailTransport: toggleTransport });

    const regRes = await request(toggleApp).post('/api/auth/register').send({
      name: 'Resend Preserve User',
      email: 'preserve-otp@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regRes.status, 201);
    const originalCode = innerTransport.getLatestCode('preserve-otp@example.com');
    assert.match(originalCode, /^\d{6}$/);

    // Expire resend cooldown while keeping OTP #1 unexpired (expires_at stays +10m)
    db.prepare(
      "UPDATE email_verifications SET created_at = datetime('now', '-120 seconds') WHERE email = ?"
    ).run('preserve-otp@example.com');

    failResend = true;
    const resendFail = await request(toggleApp).post('/api/auth/resend-verification').send({
      email: 'preserve-otp@example.com',
    });
    assert.equal(resendFail.status, 502);
    assert.equal(resendFail.body.error.code, 'EMAIL_DELIVERY_FAILED');

    // Original unexpired OTP #1 must still verify cleanly!
    const verifyRes = await request(toggleApp).post('/api/auth/verify-email').send({
      email: 'preserve-otp@example.com',
      code: originalCode,
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.user.email_verified, true);
    assert.ok(verifyRes.body.token);
  });

  it('handles concurrent registration, resend cooldown, and OTP verification atomically', async () => {
    // 1. Concurrent registration for the same email -> one 201, one 409 CONFLICT
    const [reg1, reg2] = await Promise.all([
      request(app).post('/api/auth/register').send({
        name: 'Parallel One',
        email: 'parallel-auth@example.com',
        password: 'StrongPassword123',
      }),
      request(app).post('/api/auth/register').send({
        name: 'Parallel Two',
        email: 'parallel-auth@example.com',
        password: 'StrongPassword123',
      }),
    ]);
    assert.deepEqual([reg1.status, reg2.status].sort((a, b) => a - b), [201, 409]);
    assert.equal(
      db.prepare('SELECT COUNT(*) AS count FROM users WHERE email = ?').get('parallel-auth@example.com').count,
      1
    );
    assert.equal(emailTransport.sentEmails.length, 1);

    // 2. Concurrent resend after cooldown elapsed -> one 200, one 429 VERIFICATION_COOLDOWN
    db.prepare(
      "UPDATE email_verifications SET created_at = datetime('now', '-120 seconds') WHERE email = ?"
    ).run('parallel-auth@example.com');
    const [resend1, resend2] = await Promise.all([
      request(app).post('/api/auth/resend-verification').send({ email: 'parallel-auth@example.com' }),
      request(app).post('/api/auth/resend-verification').send({ email: 'parallel-auth@example.com' }),
    ]);
    assert.deepEqual([resend1.status, resend2.status].sort((a, b) => a - b), [200, 429]);
    assert.equal(emailTransport.sentEmails.length, 2);

    // 3. Concurrent wrong OTP attempts do not drop increments, then parallel valid verify yields [200, 400]
    await Promise.all([
      request(app).post('/api/auth/verify-email').send({ email: 'parallel-auth@example.com', code: '000001' }),
      request(app).post('/api/auth/verify-email').send({ email: 'parallel-auth@example.com', code: '000002' }),
    ]);
    const latestOtpRow = db
      .prepare('SELECT attempts FROM email_verifications WHERE email = ? ORDER BY id DESC LIMIT 1')
      .get('parallel-auth@example.com');
    assert.equal(latestOtpRow.attempts, 2);

    const latestCode = emailTransport.getLatestCode('parallel-auth@example.com');
    const [ver1, ver2] = await Promise.all([
      request(app).post('/api/auth/verify-email').send({ email: 'parallel-auth@example.com', code: latestCode }),
      request(app).post('/api/auth/verify-email').send({ email: 'parallel-auth@example.com', code: latestCode }),
    ]);
    assert.deepEqual([ver1.status, ver2.status].sort((a, b) => a - b), [200, 400]);
  });

  it('re-reads verification status after password check in loginUser if verified concurrently', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Login Race User',
      email: 'login-race@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(reg.status, 201);
    const otp = emailTransport.getLatestCode('login-race@example.com');

    // Start loginUser while user is still unverified (pauses at await bcrypt.compare)
    const loginPromise = loginUser(
      db,
      { email: 'login-race@example.com', password: 'StrongPassword123' },
      { transport: emailTransport }
    );

    // Complete email verification synchronously before bcrypt.compare settles
    const verified = verifyEmailCode(db, { email: 'login-race@example.com', code: otp });
    assert.equal(verified.user.email_verified, true);

    const loginResult = await loginPromise;
    assert.equal(loginResult.user.email_verified, true);
    assert.ok(loginResult.token);
  });

  it('invalidates active JWTs on logout and preserves OTP login recovery', async () => {
    const { user, token: firstToken } = await registerAndVerifyUser(app, emailTransport, {
      name: 'Logout Session User',
      email: 'logout-revocation@example.com',
      password: 'StrongPassword123',
    });

    // Active token works before logout and never leaks internal token_version
    const beforeLogoutMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${firstToken}`);
    assert.equal(beforeLogoutMe.status, 200);
    assert.equal(beforeLogoutMe.body.user.token_version, undefined);

    // Logout revokes token_version server-side
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${firstToken}`);
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.body.message, 'Logged out successfully');

    // Logged-out JWT can no longer access protected routes or call logout again
    const afterLogoutMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${firstToken}`);
    assert.equal(afterLogoutMe.status, 401);
    assert.equal(afterLogoutMe.body.error.code, 'UNAUTHORIZED');

    const replayLogout = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${firstToken}`);
    assert.equal(replayLogout.status, 401);

    // Fresh login issues a valid new session token
    const reloginRes = await request(app).post('/api/auth/login').send({
      email: 'logout-revocation@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(reloginRes.status, 200);
    assert.ok(reloginRes.body.token);
    assert.notEqual(reloginRes.body.token, firstToken);

    const freshMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reloginRes.body.token}`);
    assert.equal(freshMe.status, 200);
    assert.equal(freshMe.body.user.id, user.id);

    // Token minted without a matching tv claim is rejected
    const missingTvToken = jwt.sign(
      { sub: user.id, email: user.email },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const missingTvMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${missingTvToken}`);
    assert.equal(missingTvMe.status, 401);
  });

  it('invalidates prior sessions across devices on password change while rotating the caller token', async () => {
    const { token: sessionAToken } = await registerAndVerifyUser(app, emailTransport, {
      name: 'Password Rotate User',
      email: 'pw-rotate@example.com',
      password: 'InitialPassword123',
    });

    const loginBRes = await request(app).post('/api/auth/login').send({
      email: 'pw-rotate@example.com',
      password: 'InitialPassword123',
    });
    assert.equal(loginBRes.status, 200);
    const sessionBToken = loginBRes.body.token;

    const pwRes = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${sessionAToken}`)
      .send({
        current_password: 'InitialPassword123',
        new_password: 'RotatedPassword456',
      });
    assert.equal(pwRes.status, 200);
    assert.equal(pwRes.body.message, 'Password updated successfully');
    assert.ok(typeof pwRes.body.token === 'string' && pwRes.body.token.length > 10);

    // Both pre-change tokens (session A and session B) are invalidated immediately
    const replayA = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionAToken}`);
    assert.equal(replayA.status, 401);

    const replayB = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionBToken}`);
    assert.equal(replayB.status, 401);

    // Rotated token returned by /password remains active for the caller
    const rotatedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${pwRes.body.token}`);
    assert.equal(rotatedMe.status, 200);
  });

  it('non-destructively migrates pre-011 databases to 011_session_revocation with default token_version=1', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-mig-011-'));
    const legacyDbPath = path.join(tempDir, 'pre011.db');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(legacyDbPath);
      legacyDb.exec('PRAGMA foreign_keys = ON;');
      legacyDb.exec(`
        CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          target_role TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
          role TEXT NOT NULL DEFAULT 'candidate',
          account_status TEXT NOT NULL DEFAULT 'active',
          email_verified INTEGER NOT NULL DEFAULT 1,
          email_verified_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
      for (const ver of [
        '001_initial_schema',
        '002_interviews',
        '003_timezone_reminders_notifications',
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
      ]) {
        legacyDb.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(ver);
      }

      const bcrypt = (await import('bcryptjs')).default;
      const hash = await bcrypt.hash('StrongPassword123', 10);
      const insertUser = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Pre-011 User', 'pre011@example.com', hash);
      const legacyUserId = Number(insertUser.lastInsertRowid);

      const migResult = runMigrations(legacyDb);
      assert.ok(migResult.appliedVersions.includes('011_session_revocation'));

      const userVersionRow = legacyDb
        .prepare('SELECT token_version FROM users WHERE id = ?')
        .get(legacyUserId);
      assert.equal(userVersionRow.token_version, 1);

      const idempotent = runMigrations(legacyDb);
      assert.equal(idempotent.applied, false);
    } finally {
      if (legacyDb && legacyDb.isOpen) legacyDb.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('prevents unverified users from signing in or using pre-existing JWTs across protected endpoints, and enforces strict token issuance', async () => {
    // Register unverified account
    const regRes = await request(app).post('/api/auth/register').send({
      name: 'Unverified Gate User',
      email: 'unverified.gate@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.token, undefined);

    const dbUser = db
      .prepare('SELECT id, email, email_verified, token_version FROM users WHERE email = ?')
      .get('unverified.gate@example.com');
    assert.equal(dbUser.email_verified, 0);

    // signToken must refuse to mint a token for an unverified user
    assert.throws(
      () =>
        signToken({
          id: dbUser.id,
          email: dbUser.email,
          email_verified: false,
          token_version: dbUser.token_version,
        }),
      (err) => err?.code === 'EMAIL_NOT_VERIFIED' && err?.statusCode === 403
    );

    // Unverified login attempt fails with 403 EMAIL_NOT_VERIFIED and returns no token
    const unverifiedLogin = await request(app).post('/api/auth/login').send({
      email: 'unverified.gate@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(unverifiedLogin.status, 403);
    assert.equal(unverifiedLogin.body.error.code, 'EMAIL_NOT_VERIFIED');
    assert.equal(unverifiedLogin.body.token, undefined);

    // Forged or pre-existing JWT for the unverified user must be rejected on all protected routes
    const unverifiedToken = jwt.sign(
      { sub: dbUser.id, email: dbUser.email, tv: dbUser.token_version },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    for (const protectedReq of [
      request(app).get('/api/auth/me').set('Authorization', `Bearer ${unverifiedToken}`),
      request(app).get('/api/applications').set('Authorization', `Bearer ${unverifiedToken}`),
      request(app).get('/api/analytics/summary').set('Authorization', `Bearer ${unverifiedToken}`),
      request(app).get('/api/resume-matcher/analyses').set('Authorization', `Bearer ${unverifiedToken}`),
      request(app).get('/api/interview-trainer/sessions').set('Authorization', `Bearer ${unverifiedToken}`),
    ]) {
      const blocked = await protectedReq;
      assert.equal(blocked.status, 403);
      assert.equal(blocked.body.error.code, 'EMAIL_NOT_VERIFIED');
    }

    // Wrong OTP -> 400
    const initialCode = emailTransport.getLatestCode('unverified.gate@example.com');
    const wrongOtp = initialCode === '000000' ? '999999' : '000000';
    const invalidRes = await request(app).post('/api/auth/verify-email').send({
      email: 'unverified.gate@example.com',
      code: wrongOtp,
    });
    assert.equal(invalidRes.status, 400);
    assert.equal(invalidRes.body.error.code, 'INVALID_VERIFICATION_CODE');

    // Expire OTP -> 410
    db.prepare(
      `UPDATE email_verifications
       SET expires_at = '2020-01-01T00:00:00.000Z',
           created_at = '2020-01-01T00:00:00.000Z'
       WHERE email = 'unverified.gate@example.com'`
    ).run();
    const expiredRes = await request(app).post('/api/auth/verify-email').send({
      email: 'unverified.gate@example.com',
      code: initialCode,
    });
    assert.equal(expiredRes.status, 410);
    assert.equal(expiredRes.body.error.code, 'VERIFICATION_CODE_EXPIRED');

    // Resend OTP -> 200 and verify -> 200 + token unlocks protected endpoints & verified login
    const resendRes = await request(app).post('/api/auth/resend-verification').send({
      email: 'unverified.gate@example.com',
    });
    assert.equal(resendRes.status, 200);
    const freshCode = emailTransport.getLatestCode('unverified.gate@example.com');
    assert.ok(freshCode);

    const verifyRes = await request(app).post('/api/auth/verify-email').send({
      email: 'unverified.gate@example.com',
      code: freshCode,
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.body.user.email_verified, true);
    assert.ok(verifyRes.body.token);

    const verifiedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${verifyRes.body.token}`);
    assert.equal(verifiedMe.status, 200);
    assert.equal(verifiedMe.body.user.email, 'unverified.gate@example.com');

    const verifiedLogin = await request(app).post('/api/auth/login').send({
      email: 'unverified.gate@example.com',
      password: 'StrongPassword123',
    });
    assert.equal(verifiedLogin.status, 200);
    assert.ok(verifiedLogin.body.token);
  });
});

