import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-integration-'));
const tempDbPath = path.join(tempDir, 'jobtrack-integration.db');
const tempUploadDir = path.join(tempDir, 'uploads');

process.env.NODE_ENV = 'test';
process.env.DB_PATH = tempDbPath;
process.env.UPLOAD_DIR = tempUploadDir;
process.env.JWT_SECRET = 'integration-test-secret-at-least-32-chars';
process.env.CORS_ORIGIN = 'http://localhost:5173';

const { initDatabase, runMigrations } = await import('../backend/src/db/migrate.js');
const { provisionAdminUser } = await import('../backend/src/db/provisionAdmin.js');
const { closeDb } = await import('../backend/src/db/connection.js');
const { createApp } = await import('../backend/src/app.js');
const { runDueRemindersCycle } = await import('../backend/src/services/reminderScheduler.js');
const { getUpcomingInterviews } = await import('../backend/src/services/interviewService.js');

function assertErrorShape(payload, expectedCode) {
  assert.ok(payload && typeof payload === 'object', 'Error payload must be an object');
  assert.ok(payload.error && typeof payload.error === 'object', 'Missing top-level error object');
  assert.equal(payload.error.code, expectedCode, `Expected error.code ${expectedCode}`);
  assert.equal(typeof payload.error.message, 'string', 'error.message must be a string');
  assert.ok(payload.error.message.length > 0, 'error.message must not be empty');
  assert.ok(Array.isArray(payload.error.details), 'error.details must be an array');
}

async function apiRequest(baseUrl, route, { method = 'GET', token = null, body = undefined, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    reqHeaders['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => null);
  return { status: response.status, headers: response.headers, payload };
}

async function apiRawRequest(baseUrl, route, { method = 'GET', token = null, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: reqHeaders,
  });

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const text = buffer.toString('utf8');
  let json = null;
  if ((response.headers.get('content-type') || '').includes('application/json')) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: response.status, headers: response.headers, buffer, text, json };
}

function logPass(label) {
  console.log(`[PASS] ${label}`);
}

function createMockEmailTransport() {
  const sentEmails = [];
  return {
    sentEmails,
    async sendMail(mailOptions) {
      const text = String(mailOptions?.text || '');
      const match = /\b(\d{6})\b/.exec(text);
      sentEmails.push({
        to: mailOptions?.to,
        code: match ? match[1] : null,
      });
      return { messageId: `verify-int-${sentEmails.length}` };
    },
    getLatestCode(email) {
      const target = String(email || '').trim().toLowerCase();
      for (let i = sentEmails.length - 1; i >= 0; i -= 1) {
        if (String(sentEmails[i].to || '').trim().toLowerCase() === target && sentEmails[i].code) {
          return sentEmails[i].code;
        }
      }
      return null;
    },
  };
}

let server = null;

try {
  console.log(`Using isolated SQLite database: ${tempDbPath}`);
  console.log(`Using isolated upload directory: ${tempUploadDir}`);
  const db = initDatabase(tempDbPath);
  const emailTransport = createMockEmailTransport();
  const app = createApp({ db, uploadDir: tempUploadDir, emailTransport });

  server = await new Promise((resolve) => {
    const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`Live Express server listening at ${baseUrl}`);

  // 1. Health check, CORS header, and 404 route format
  {
    const res = await apiRequest(baseUrl, '/api/health', {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.payload.status, 'ok');
    assert.equal(res.payload.database, 'connected');
    assert.ok(!Number.isNaN(Date.parse(res.payload.timestamp)), 'Health timestamp must be ISO date');
    assert.equal(res.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const missing = await apiRequest(baseUrl, '/api/does-not-exist');
    assert.equal(missing.status, 404);
    assertErrorShape(missing.payload, 'NOT_FOUND');
    logPass('Health check, CORS headers, and 404 error contract');
  }

  // 2. Auth lifecycle, validation errors, conflict, profile, and password change
  let tokenA = '';
  let userAId = 0;

  {
    const unauth = await apiRequest(baseUrl, '/api/auth/me');
    assert.equal(unauth.status, 401);
    assertErrorShape(unauth.payload, 'UNAUTHORIZED');

    const badReg = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'A', email: 'not-an-email', password: 'short' },
    });
    assert.equal(badReg.status, 400);
    assertErrorShape(badReg.payload, 'VALIDATION_ERROR');
    assert.ok(badReg.payload.error.details.some((d) => d.field === 'email'));
    assert.ok(badReg.payload.error.details.some((d) => d.field === 'password'));

    const regA = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alex Rivera',
        email: 'Alex@Example.com',
        password: 'InitialPassword123!',
        target_role: 'Full-Stack Engineer',
        location: 'Seattle, WA',
      },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.payload.requiresVerification, true);
    assert.equal(regA.payload.user.email, 'alex@example.com');
    assert.equal(regA.payload.user.password_hash, undefined);
    assert.equal(regA.payload.token, undefined);
    userAId = regA.payload.user.id;

    const verifyA = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'alex@example.com',
        code: emailTransport.getLatestCode('alex@example.com'),
      },
    });
    assert.equal(verifyA.status, 200);
    assert.ok(typeof verifyA.payload.token === 'string' && verifyA.payload.token.length > 10);
    tokenA = verifyA.payload.token;

    const dupReg = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Alex Duplicate',
        email: 'ALEX@example.com',
        password: 'InitialPassword123!',
      },
    });
    assert.equal(dupReg.status, 409);
    assertErrorShape(dupReg.payload, 'CONFLICT');

    const badLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alex@example.com', password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);
    assertErrorShape(badLogin.payload, 'UNAUTHORIZED');

    const loginA = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alex@example.com', password: 'InitialPassword123!' },
    });
    assert.equal(loginA.status, 200);
    assert.equal(loginA.payload.user.id, userAId);
    assert.equal(loginA.payload.user.password_hash, undefined);
    tokenA = loginA.payload.token;

    const meRes = await apiRequest(baseUrl, '/api/auth/me', { token: tokenA });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.payload.user.email, 'alex@example.com');
    assert.equal(meRes.payload.user.password_hash, undefined);

    const emptyProfile = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: {},
    });
    assert.equal(emptyProfile.status, 400);
    assertErrorShape(emptyProfile.payload, 'VALIDATION_ERROR');

    const updatedProfile = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: {
        name: 'Alex M. Rivera',
        target_role: 'Staff Engineer',
        location: 'Remote, US',
      },
    });
    assert.equal(updatedProfile.status, 200);
    assert.equal(updatedProfile.payload.user.name, 'Alex M. Rivera');
    assert.equal(updatedProfile.payload.user.target_role, 'Staff Engineer');
    assert.equal(updatedProfile.payload.user.location, 'Remote, US');

    const wrongPwChange = await apiRequest(baseUrl, '/api/auth/password', {
      method: 'PATCH',
      token: tokenA,
      body: {
        current_password: 'NotThePassword',
        new_password: 'UpdatedPassword456!',
      },
    });
    assert.equal(wrongPwChange.status, 401);
    assertErrorShape(wrongPwChange.payload, 'UNAUTHORIZED');

    const pwChange = await apiRequest(baseUrl, '/api/auth/password', {
      method: 'PATCH',
      token: tokenA,
      body: {
        current_password: 'InitialPassword123!',
        new_password: 'UpdatedPassword456!',
      },
    });
    assert.equal(pwChange.status, 200);
    assert.equal(pwChange.payload.message, 'Password updated successfully');

    const oldLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alex@example.com', password: 'InitialPassword123!' },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alex@example.com', password: 'UpdatedPassword456!' },
    });
    assert.equal(newLogin.status, 200);
    tokenA = newLogin.payload.token;

    const logoutRes = await apiRequest(baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.payload.message, 'Logged out successfully');

    const postLogoutMe = await apiRequest(baseUrl, '/api/auth/me', { token: tokenA });
    assert.equal(postLogoutMe.status, 401);
    assertErrorShape(postLogoutMe.payload, 'UNAUTHORIZED');

    const postLogoutLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'alex@example.com', password: 'UpdatedPassword456!' },
    });
    assert.equal(postLogoutLogin.status, 200);
    tokenA = postLogoutLogin.payload.token;

    logPass('Auth register, 409 conflict, login, /me, profile update, password change & re-login');
  }

  // 3. Job Applications CRUD, validation, search/filter/sort/pagination, status history
  let app1Id = 0;
  let app2Id = 0;
  let app3Id = 0;
  const currentMonthDate = `${new Date().toISOString().slice(0, 7)}-01`;

  {
    const invalidApp = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Invalid Corp',
        role_title: 'Engineer',
        salary_min: 180000,
        salary_max: 140000,
        job_url: 'ftp://invalid.example.com',
      },
    });
    assert.equal(invalidApp.status, 400);
    assertErrorShape(invalidApp.payload, 'VALIDATION_ERROR');

    const create1 = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Acme Corp',
        role_title: 'Senior Software Engineer',
        status: 'Saved',
        work_mode: 'Remote',
        location: 'Remote',
        salary_min: 130000,
        salary_max: 165000,
        job_url: 'https://acme.example/jobs/1',
        source: 'LinkedIn',
        notes: 'Strong match on Node and React',
      },
    });
    assert.equal(create1.status, 201);
    app1Id = create1.payload.application.id;
    assert.equal(create1.payload.application.applied_date, null);

    const create2 = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Beta Labs',
        role_title: 'Platform Engineer',
        status: 'Applied',
        work_mode: 'Hybrid',
        location: 'Seattle, WA',
        salary_min: 140000,
        salary_max: 170000,
        source: 'Referral',
        notes: 'Referred by engineering lead',
      },
    });
    assert.equal(create2.status, 201);
    app2Id = create2.payload.application.id;
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(create2.payload.application.applied_date));

    const create3 = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Gamma Systems',
        role_title: 'Backend Engineer',
        status: 'Applied',
        applied_date: currentMonthDate,
        work_mode: 'Onsite',
        location: 'Austin, TX',
      },
    });
    assert.equal(create3.status, 201);
    app3Id = create3.payload.application.id;

    // Transition App 1: Saved -> Applied
    const status1 = await apiRequest(baseUrl, `/api/applications/${app1Id}/status`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'Applied', note: 'Submitted application via portal' },
    });
    assert.equal(status1.status, 200);
    assert.equal(status1.payload.application.status, 'Applied');
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(status1.payload.application.applied_date));
    assert.equal(status1.payload.historyEntry.from_status, 'Saved');
    assert.equal(status1.payload.historyEntry.to_status, 'Applied');

    // Transition App 2: Applied -> Interviewing -> Offer (via PATCH /:id)
    const status2 = await apiRequest(baseUrl, `/api/applications/${app2Id}/status`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'Interviewing', note: 'Technical round scheduled' },
    });
    assert.equal(status2.status, 200);

    const patch2 = await apiRequest(baseUrl, `/api/applications/${app2Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: {
        status: 'Offer',
        salary_max: 185000,
        status_note: 'Received written offer',
      },
    });
    assert.equal(patch2.status, 200);
    assert.equal(patch2.payload.application.status, 'Offer');
    assert.equal(patch2.payload.application.salary_max, 185000);

    // Transition App 3: Applied -> Rejected
    const status3 = await apiRequest(baseUrl, `/api/applications/${app3Id}/status`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'Rejected', note: 'Role filled internally' },
    });
    assert.equal(status3.status, 200);

    // Detail + History
    const detail1 = await apiRequest(baseUrl, `/api/applications/${app1Id}`, { token: tokenA });
    assert.equal(detail1.status, 200);
    assert.equal(detail1.payload.application.company, 'Acme Corp');
    assert.equal(detail1.payload.history.length, 2);
    assert.equal(detail1.payload.history[0].to_status, 'Applied');
    assert.equal(detail1.payload.history[1].to_status, 'Saved');

    const history2 = await apiRequest(baseUrl, `/api/applications/${app2Id}/history`, {
      token: tokenA,
    });
    assert.equal(history2.status, 200);
    assert.equal(history2.payload.history.length, 3);
    assert.equal(history2.payload.history[0].to_status, 'Offer');

    // Search, Filter, Sort, Pagination
    const searchRes = await apiRequest(baseUrl, '/api/applications?search=Acme', {
      token: tokenA,
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.payload.applications.length, 1);
    assert.equal(searchRes.payload.applications[0].id, app1Id);

    const filterRes = await apiRequest(
      baseUrl,
      '/api/applications?status=Offer&work_mode=Hybrid',
      { token: tokenA }
    );
    assert.equal(filterRes.status, 200);
    assert.equal(filterRes.payload.applications.length, 1);
    assert.equal(filterRes.payload.applications[0].id, app2Id);

    const page1 = await apiRequest(
      baseUrl,
      '/api/applications?sort_by=company&sort_order=asc&page=1&limit=2',
      { token: tokenA }
    );
    assert.equal(page1.status, 200);
    assert.equal(page1.payload.applications.length, 2);
    assert.equal(page1.payload.applications[0].company, 'Acme Corp');
    assert.equal(page1.payload.applications[1].company, 'Beta Labs');
    assert.deepEqual(page1.payload.pagination, {
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    const page2 = await apiRequest(
      baseUrl,
      '/api/applications?sort_by=company&sort_order=asc&page=2&limit=2',
      { token: tokenA }
    );
    assert.equal(page2.status, 200);
    assert.equal(page2.payload.applications.length, 1);
    assert.equal(page2.payload.applications[0].company, 'Gamma Systems');

    const badId = await apiRequest(baseUrl, '/api/applications/not-an-int', { token: tokenA });
    assert.equal(badId.status, 400);
    assertErrorShape(badId.payload, 'VALIDATION_ERROR');

    logPass('Applications CRUD, validation, search/filter/sort/pagination, status transitions & history');
  }

  // 4. Multi-user isolation (User B)
  let tokenB = '';
  {
    const regB = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Taylor Chen',
        email: 'taylor@example.com',
        password: 'TaylorPassword123!',
      },
    });
    assert.equal(regB.status, 201);
    const verifyB = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'taylor@example.com',
        code: emailTransport.getLatestCode('taylor@example.com'),
      },
    });
    assert.equal(verifyB.status, 200);
    tokenB = verifyB.payload.token;

    const listB = await apiRequest(baseUrl, '/api/applications', { token: tokenB });
    assert.equal(listB.status, 200);
    assert.equal(listB.payload.applications.length, 0);
    assert.equal(listB.payload.pagination.total, 0);

    for (const check of [
      { route: `/api/applications/${app1Id}`, method: 'GET' },
      { route: `/api/applications/${app1Id}`, method: 'PATCH', body: { company: 'Hijack' } },
      { route: `/api/applications/${app1Id}/status`, method: 'PATCH', body: { status: 'Offer' } },
      { route: `/api/applications/${app1Id}/history`, method: 'GET' },
      { route: `/api/applications/${app1Id}`, method: 'DELETE' },
    ]) {
      const isoRes = await apiRequest(baseUrl, check.route, {
        method: check.method,
        token: tokenB,
        body: check.body,
      });
      assert.equal(isoRes.status, 404, `Expected 404 for User B ${check.method} ${check.route}`);
      assertErrorShape(isoRes.payload, 'NOT_FOUND');
    }

    const summaryB = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenB });
    assert.equal(summaryB.status, 200);
    assert.equal(summaryB.payload.summary.totalApplications, 0);
    assert.equal(summaryB.payload.summary.responseRate, 0);

    const trendsB = await apiRequest(baseUrl, '/api/analytics/trends', { token: tokenB });
    assert.equal(trendsB.status, 200);
    assert.equal(trendsB.payload.recentActivity.length, 0);

    logPass('Multi-user isolation enforced across applications, history, and analytics');
  }

  // 5. Analytics verification against real DB state
  {
    const summaryRes = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenA });
    assert.equal(summaryRes.status, 200);
    assert.deepEqual(summaryRes.payload.summary, {
      totalApplications: 3,
      savedCount: 0,
      activeCount: 1,
      appliedCount: 1,
      interviewingCount: 0,
      offerCount: 1,
      rejectedCount: 1,
      withdrawnCount: 0,
      responseRate: 66.7,
      interviewRate: 33.3,
      offerRate: 33.3,
    });

    const distRes = await apiRequest(baseUrl, '/api/analytics/distribution', { token: tokenA });
    assert.equal(distRes.status, 200);
    assert.equal(distRes.payload.distribution.length, 6);
    const byStatus = Object.fromEntries(
      distRes.payload.distribution.map((item) => [item.status, item])
    );
    assert.equal(byStatus.Applied.count, 1);
    assert.equal(byStatus.Applied.percentage, 33.3);
    assert.equal(byStatus.Offer.count, 1);
    assert.equal(byStatus.Rejected.count, 1);
    assert.deepEqual(distRes.payload.workModes, [
      { work_mode: 'Remote', count: 1 },
      { work_mode: 'Hybrid', count: 1 },
      { work_mode: 'Onsite', count: 1 },
    ]);

    const trendsRes = await apiRequest(baseUrl, '/api/analytics/trends?months=6', {
      token: tokenA,
    });
    assert.equal(trendsRes.status, 200);
    assert.equal(trendsRes.payload.trends.length, 6);
    const currentBucket = trendsRes.payload.trends[trendsRes.payload.trends.length - 1];
    assert.equal(currentBucket.applications, 3);
    assert.equal(currentBucket.interviews, 1);
    assert.equal(currentBucket.offers, 1);
    assert.ok(trendsRes.payload.recentActivity.length >= 6);
    assert.equal(trendsRes.payload.recentActivity[0].company, 'Gamma Systems');
    assert.equal(trendsRes.payload.recentActivity[0].to_status, 'Rejected');

    const badTrends = await apiRequest(baseUrl, '/api/analytics/trends?months=99', {
      token: tokenA,
    });
    assert.equal(badTrends.status, 400);
    assertErrorShape(badTrends.payload, 'VALIDATION_ERROR');

    logPass('Analytics /summary, /distribution, /trends match real SQLite state');
  }

  // 6. Delete + Cascade verification
  {
    const delRes = await apiRequest(baseUrl, `/api/applications/${app3Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.payload.message, 'Application deleted');
    assert.equal(delRes.payload.id, app3Id);

    const afterDel = await apiRequest(baseUrl, `/api/applications/${app3Id}`, {
      token: tokenA,
    });
    assert.equal(afterDel.status, 404);
    assertErrorShape(afterDel.payload, 'NOT_FOUND');

    const cascadedHistory = db
      .prepare('SELECT COUNT(*) AS count FROM status_history WHERE application_id = ?')
      .get(app3Id);
    assert.equal(Number(cascadedHistory.count), 0);

    const updatedSummary = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenA });
    assert.equal(updatedSummary.status, 200);
    assert.equal(updatedSummary.payload.summary.totalApplications, 2);
    assert.equal(updatedSummary.payload.summary.rejectedCount, 0);

    logPass('Application deletion, ON DELETE CASCADE history cleanup, and post-delete analytics');
  }

  // 7. Phase 1 non-destructive 002_interviews migration check on seeded Phase 0 database
  {
    const upgradeDbPath = path.join(tempDir, 'phase0-upgrade.db');
    const upgradeDb = new DatabaseSync(upgradeDbPath);
    try {
      upgradeDb.exec('PRAGMA foreign_keys = ON;');
      upgradeDb.exec(`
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
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE job_applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          company TEXT NOT NULL,
          role_title TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite')),
          salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
          salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_status TEXT CHECK (from_status IS NULL OR from_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          to_status TEXT NOT NULL CHECK (to_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          note TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
      upgradeDb.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('001_initial_schema');
      upgradeDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy@example.com', 'hashed-secret');
      upgradeDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(1, 'Legacy Corp', 'Backend Engineer', 'Interviewing');

      const firstRun = runMigrations(upgradeDb);
      assert.equal(firstRun.applied, true);
      assert.deepEqual(firstRun.appliedVersions, [
        '002_interviews',
        '003_timezone_reminders_notifications',
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]);

      const repeatRun = runMigrations(upgradeDb);
      assert.equal(repeatRun.applied, false);
      assert.deepEqual(repeatRun.appliedVersions, []);

      const legacyUser = upgradeDb
        .prepare('SELECT id, email, email_verified FROM users WHERE id = 1')
        .get();
      const legacyApp = upgradeDb
        .prepare('SELECT id, company, status FROM job_applications WHERE id = 1')
        .get();
      assert.equal(legacyUser.email, 'legacy@example.com');
      assert.equal(legacyUser.email_verified, 0);
      assert.equal(legacyApp.company, 'Legacy Corp');
      assert.equal(legacyApp.status, 'Interviewing');

      const indexes = upgradeDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'interviews'")
        .all()
        .map((row) => row.name);
      assert.ok(indexes.includes('idx_interviews_user_date'));
      assert.ok(indexes.includes('idx_interviews_application_id'));
      assert.ok(indexes.includes('idx_interviews_user_status'));
    } finally {
      upgradeDb.close();
    }

    logPass('Phase 1 non-destructive 002_interviews migration preserves Phase 0 data');
  }

  // 8. Phase 1 Interview Management (/api/interviews) end-to-end verification
  {
    const unauthList = await apiRequest(baseUrl, '/api/interviews');
    assert.equal(unauthList.status, 401);
    assertErrorShape(unauthList.payload, 'UNAUTHORIZED');

    const unauthUpcoming = await apiRequest(baseUrl, '/api/interviews/upcoming');
    assert.equal(unauthUpcoming.status, 401);
    assertErrorShape(unauthUpcoming.payload, 'UNAUTHORIZED');

    const badTime = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app1Id,
        interview_type: 'technical',
        scheduled_date: '2027-02-30',
        scheduled_time: '25:99',
        duration_minutes: 2,
      },
    });
    assert.equal(badTime.status, 400);
    assertErrorShape(badTime.payload, 'VALIDATION_ERROR');

    const badIdParam = await apiRequest(baseUrl, '/api/interviews/not-an-id', {
      token: tokenA,
    });
    assert.equal(badIdParam.status, 400);
    assertErrorShape(badIdParam.payload, 'VALIDATION_ERROR');

    const missingApp = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: 999999,
        interview_type: 'phone',
        scheduled_date: '2027-03-10',
        scheduled_time: '10:00',
      },
    });
    assert.equal(missingApp.status, 404);
    assertErrorShape(missingApp.payload, 'NOT_FOUND');

    const nowMs = Date.now();
    const dayOffsetIso = (days) => new Date(nowMs + days * 86400000).toISOString().slice(0, 10);
    const futureDay1 = dayOffsetIso(2);
    const futureDay2 = dayOffsetIso(5);
    const futureDay3 = dayOffsetIso(9);
    const futureDay4 = dayOffsetIso(12);
    const pastDay = dayOffsetIso(-3);

    // Create across all 6 types and all 4 statuses
    const iPhone = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app1Id,
        interview_type: 'phone',
        status: 'completed',
        scheduled_date: pastDay,
        scheduled_time: '09:30',
        duration_minutes: 30,
        location_or_link: '+1-555-0100',
        interviewer_name: 'Sam Patel',
        prep_checklist: [{ id: 'p1', label: 'Review job description', done: true }],
        questions: 'Ask about team roadmap',
        feedback: 'Great initial call',
        notes: 'Moved to next round',
      },
    });
    assert.equal(iPhone.status, 201);
    assert.equal(iPhone.payload.interview.company, 'Acme Corp');
    assert.equal(iPhone.payload.interview.role_title, 'Senior Software Engineer');
    assert.equal(iPhone.payload.interview.application_status, 'Applied');
    assert.equal(iPhone.payload.interview.prep_checklist.length, 1);

    const iVideo = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app1Id,
        interview_type: 'video',
        status: 'upcoming',
        scheduled_date: futureDay2,
        scheduled_time: '14:00',
        duration_minutes: 45,
        location_or_link: 'https://meet.example.com/acme-video',
        interviewer_name: 'Jordan Lee',
        prep_checklist: [
          { id: 'v1', label: 'Test camera and mic', done: false },
          { id: 'v2', label: 'Prepare architecture stories', done: true },
        ],
        questions: 'Ask about observability stack',
      },
    });
    assert.equal(iVideo.status, 201);
    const videoId = iVideo.payload.interview.id;

    const iTech = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app1Id,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: futureDay1,
        scheduled_time: '11:00',
        duration_minutes: 60,
        interviewer_name: 'Morgan Kim',
        notes: 'Live coding session',
      },
    });
    assert.equal(iTech.status, 201);
    const techId = iTech.payload.interview.id;

    const iBehavioral = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app2Id,
        interview_type: 'behavioral',
        status: 'upcoming',
        scheduled_date: futureDay3,
        scheduled_time: '15:30',
      },
    });
    assert.equal(iBehavioral.status, 201);

    const iHr = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app2Id,
        interview_type: 'hr',
        status: 'missed',
        scheduled_date: futureDay4,
        scheduled_time: '16:00',
      },
    });
    assert.equal(iHr.status, 201);

    const iFinal = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: app2Id,
        interview_type: 'final',
        status: 'cancelled',
        scheduled_date: futureDay4,
        scheduled_time: '17:00',
      },
    });
    assert.equal(iFinal.status, 201);
    const finalId = iFinal.payload.interview.id;

    // GET /upcoming ordering & limit
    const upcomingRes = await apiRequest(baseUrl, '/api/interviews/upcoming?limit=2', {
      token: tokenA,
    });
    assert.equal(upcomingRes.status, 200);
    assert.equal(upcomingRes.payload.interviews.length, 2);
    assert.equal(upcomingRes.payload.interviews[0].id, techId);
    assert.equal(upcomingRes.payload.interviews[1].id, videoId);
    assert.ok(upcomingRes.payload.interviews.every((item) => item.status === 'upcoming'));

    // GET /api/interviews filters
    const byStatus = await apiRequest(baseUrl, '/api/interviews?status=upcoming', {
      token: tokenA,
    });
    assert.equal(byStatus.status, 200);
    assert.equal(byStatus.payload.interviews.length, 3);

    const byTypeAndApp = await apiRequest(
      baseUrl,
      `/api/interviews?interview_type=technical&application_id=${app1Id}`,
      { token: tokenA }
    );
    assert.equal(byTypeAndApp.status, 200);
    assert.equal(byTypeAndApp.payload.interviews.length, 1);
    assert.equal(byTypeAndApp.payload.interviews[0].id, techId);

    const byDateRange = await apiRequest(
      baseUrl,
      `/api/interviews?from_date=${futureDay1}&to_date=${futureDay2}`,
      { token: tokenA }
    );
    assert.equal(byDateRange.status, 200);
    assert.equal(byDateRange.payload.interviews.length, 2);

    const bySearch = await apiRequest(baseUrl, '/api/interviews?search=Morgan', {
      token: tokenA,
    });
    assert.equal(bySearch.status, 200);
    assert.equal(bySearch.payload.interviews.length, 1);
    assert.equal(bySearch.payload.interviews[0].id, techId);

    // GET /:id & PATCH /:id (checklist toggle, feedback, questions, status transition)
    const detailVideo = await apiRequest(baseUrl, `/api/interviews/${videoId}`, {
      token: tokenA,
    });
    assert.equal(detailVideo.status, 200);
    assert.equal(detailVideo.payload.interview.prep_checklist.length, 2);

    const patchVideo = await apiRequest(baseUrl, `/api/interviews/${videoId}`, {
      method: 'PATCH',
      token: tokenA,
      body: {
        status: 'completed',
        prep_checklist: [
          { id: 'v1', label: 'Test camera and mic', done: true },
          { id: 'v2', label: 'Prepare architecture stories', done: true },
        ],
        questions: 'Asked about deployment cadence and on-call',
        feedback: 'Strong architecture discussion; follow up with hiring manager',
      },
    });
    assert.equal(patchVideo.status, 200);
    assert.equal(patchVideo.payload.interview.status, 'completed');
    assert.equal(patchVideo.payload.interview.prep_checklist[0].done, true);
    assert.equal(
      patchVideo.payload.interview.feedback,
      'Strong architecture discussion; follow up with hiring manager'
    );

    // Multi-user isolation for interviews
    const listInterviewsB = await apiRequest(baseUrl, '/api/interviews', { token: tokenB });
    assert.equal(listInterviewsB.status, 200);
    assert.equal(listInterviewsB.payload.interviews.length, 0);

    const upcomingB = await apiRequest(baseUrl, '/api/interviews/upcoming', { token: tokenB });
    assert.equal(upcomingB.status, 200);
    assert.equal(upcomingB.payload.interviews.length, 0);

    const createUnownedAppB = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenB,
      body: {
        application_id: app1Id,
        interview_type: 'phone',
        scheduled_date: futureDay1,
        scheduled_time: '12:00',
      },
    });
    assert.equal(createUnownedAppB.status, 404);
    assertErrorShape(createUnownedAppB.payload, 'NOT_FOUND');

    for (const check of [
      { route: `/api/interviews/${techId}`, method: 'GET' },
      { route: `/api/interviews/${techId}`, method: 'PATCH', body: { status: 'cancelled' } },
      { route: `/api/interviews/${techId}`, method: 'DELETE' },
    ]) {
      const isoInterview = await apiRequest(baseUrl, check.route, {
        method: check.method,
        token: tokenB,
        body: check.body,
      });
      assert.equal(isoInterview.status, 404);
      assertErrorShape(isoInterview.payload, 'NOT_FOUND');
    }

    // DELETE /api/interviews/:id
    const delInterview = await apiRequest(baseUrl, `/api/interviews/${finalId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delInterview.status, 200);
    assert.equal(delInterview.payload.message, 'Interview deleted');
    assert.equal(delInterview.payload.id, finalId);

    const afterDelInterview = await apiRequest(baseUrl, `/api/interviews/${finalId}`, {
      token: tokenA,
    });
    assert.equal(afterDelInterview.status, 404);

    // ON DELETE CASCADE when parent job_application is deleted
    const delParentApp = await apiRequest(baseUrl, `/api/applications/${app1Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delParentApp.status, 200);

    const cascadedInterviews = db
      .prepare('SELECT COUNT(*) AS count FROM interviews WHERE application_id = ?')
      .get(app1Id);
    assert.equal(Number(cascadedInterviews.count), 0);

    const afterCascadeGet = await apiRequest(baseUrl, `/api/interviews/${techId}`, {
      token: tokenA,
    });
    assert.equal(afterCascadeGet.status, 404);

    logPass('Interviews API CRUD, /upcoming, filters, checklists, isolation, and cascade delete');
  }

  // 9. Phase 2 non-destructive 003_timezone_reminders_notifications migration on seeded Phase 0+1 DB
  {
    const phase01DbPath = path.join(tempDir, 'phase01-upgrade.db');
    const phase01Db = new DatabaseSync(phase01DbPath);
    try {
      phase01Db.exec('PRAGMA foreign_keys = ON;');
      phase01Db.exec(`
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
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE job_applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          company TEXT NOT NULL,
          role_title TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite')),
          salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
          salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_status TEXT CHECK (from_status IS NULL OR from_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          to_status TEXT NOT NULL CHECK (to_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          note TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE interviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_type TEXT NOT NULL CHECK (interview_type IN ('phone', 'video', 'technical', 'behavioral', 'hr', 'final')),
          status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'missed', 'cancelled')),
          scheduled_date TEXT NOT NULL,
          scheduled_time TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
          location_or_link TEXT NOT NULL DEFAULT '',
          interviewer_name TEXT NOT NULL DEFAULT '',
          prep_checklist TEXT NOT NULL DEFAULT '[]',
          questions TEXT NOT NULL DEFAULT '',
          feedback TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
      phase01Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('001_initial_schema');
      phase01Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('002_interviews');
      phase01Db
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Phase1 User', 'phase1@example.com', 'hashed-secret');
      phase01Db
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(1, 'Phase1 Corp', 'Platform Engineer', 'Interviewing');
      phase01Db
        .prepare(
          'INSERT INTO interviews (user_id, application_id, interview_type, scheduled_date, scheduled_time) VALUES (?, ?, ?, ?, ?)'
        )
        .run(1, 1, 'technical', '2027-01-15', '10:00');

      const migrationResult = runMigrations(phase01Db);
      assert.equal(migrationResult.applied, true);
      assert.deepEqual(migrationResult.appliedVersions, [
        '003_timezone_reminders_notifications',
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]);

      const repeatResult = runMigrations(phase01Db);
      assert.equal(repeatResult.applied, false);

      const migratedUser = phase01Db
        .prepare('SELECT id, email, timezone FROM users WHERE id = 1')
        .get();
      assert.equal(migratedUser.email, 'phase1@example.com');
      assert.equal(migratedUser.timezone, 'Asia/Kolkata');

      const migratedInterview = phase01Db
        .prepare('SELECT id, interview_type FROM interviews WHERE id = 1')
        .get();
      assert.equal(migratedInterview.interview_type, 'technical');

      const reminderIndexes = phase01Db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('reminders', 'notifications')")
        .all()
        .map((r) => r.name);
      for (const expectedIdx of [
        'idx_reminders_user_status_due',
        'idx_reminders_due_pending',
        'idx_reminders_application_id',
        'idx_reminders_interview_id',
        'idx_notifications_user_read_created',
        'idx_notifications_application_id',
        'idx_notifications_interview_id',
      ]) {
        assert.ok(reminderIndexes.includes(expectedIdx), `Missing index ${expectedIdx}`);
      }
    } finally {
      phase01Db.close();
    }

    logPass('Phase 2 non-destructive 003 migration preserves Phase 0+1 data and sets default timezone');
  }

  // 10. User timezone profile update & Phase 1 UTC date boundary resolution
  {
    const meInitial = await apiRequest(baseUrl, '/api/auth/me', { token: tokenA });
    assert.equal(meInitial.status, 200);
    assert.equal(meInitial.payload.user.timezone, 'Asia/Kolkata');

    const badTz = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: { timezone: 'Mars/Olympus_Mons' },
    });
    assert.equal(badTz.status, 400);
    assertErrorShape(badTz.payload, 'VALIDATION_ERROR');

    const setNyTz = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: { timezone: 'America/New_York' },
    });
    assert.equal(setNyTz.status, 200);
    assert.equal(setNyTz.payload.user.timezone, 'America/New_York');

    // Create a boundary application & interview on 2027-06-14 22:30
    // At 2027-06-15T02:00:00.000Z:
    //   - America/New_York is 2027-06-14 22:00 (upcoming!)
    //   - Asia/Kolkata is 2027-06-15 07:30 (already passed!)
    const tzAppRes = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Timezone Boundary Co',
        role_title: 'Staff Engineer',
        status: 'Interviewing',
      },
    });
    assert.equal(tzAppRes.status, 201);
    const tzAppId = tzAppRes.payload.application.id;

    const tzIntRes = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: tzAppId,
        interview_type: 'video',
        status: 'upcoming',
        scheduled_date: '2027-06-14',
        scheduled_time: '22:30',
      },
    });
    assert.equal(tzIntRes.status, 201);
    const tzIntId = tzIntRes.payload.interview.id;

    const boundaryNow = new Date('2027-06-15T02:00:00.000Z');
    const upcomingNy = getUpcomingInterviews(db, userAId, { limit: 20, nowDate: boundaryNow });
    assert.ok(
      upcomingNy.interviews.some((i) => i.id === tzIntId),
      'Interview at 2027-06-14 22:30 must be upcoming in America/New_York at 2027-06-15T02:00Z'
    );

    const setIstTz = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: { timezone: 'Asia/Kolkata' },
    });
    assert.equal(setIstTz.status, 200);
    assert.equal(setIstTz.payload.user.timezone, 'Asia/Kolkata');

    const upcomingIst = getUpcomingInterviews(db, userAId, { limit: 20, nowDate: boundaryNow });
    assert.ok(
      !upcomingIst.interviews.some((i) => i.id === tzIntId),
      'Interview at 2027-06-14 22:30 must NOT be upcoming in Asia/Kolkata at 2027-06-15T02:00Z'
    );

    // Clean up boundary test app (cascades interview & reminders)
    const delTzApp = await apiRequest(baseUrl, `/api/applications/${tzAppId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delTzApp.status, 200);

    logPass('User timezone validation/profile update and UTC date boundary fix verified');
  }

  // 11. Automatic 5-day follow-up, 2h interview, thank-you reminders & duplicate-safe scheduler
  let autoAppId = 0;
  {
    const autoAppRes = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Reminder Flow Corp',
        role_title: 'Senior Full-Stack Engineer',
        status: 'Applied',
        applied_date: '2026-12-01',
        work_mode: 'Remote',
      },
    });
    assert.equal(autoAppRes.status, 201);
    autoAppId = autoAppRes.payload.application.id;

    const followUps1 = await apiRequest(
      baseUrl,
      `/api/reminders?application_id=${autoAppId}&reminder_type=follow_up&status=pending`,
      { token: tokenA }
    );
    assert.equal(followUps1.status, 200);
    assert.equal(followUps1.payload.reminders.length, 1);
    // 2026-12-01 + 5 days = 2026-12-06 09:00 Asia/Kolkata -> 2026-12-06T03:30:00.000Z
    assert.equal(followUps1.payload.reminders[0].due_at, '2026-12-06T03:30:00.000Z');

    // Reschedule applied_date -> old pending follow-up cancelled, new one created
    const patchDateRes = await apiRequest(baseUrl, `/api/applications/${autoAppId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { applied_date: '2026-12-02' },
    });
    assert.equal(patchDateRes.status, 200);

    const followUps2 = await apiRequest(
      baseUrl,
      `/api/reminders?application_id=${autoAppId}&reminder_type=follow_up&status=pending`,
      { token: tokenA }
    );
    assert.equal(followUps2.status, 200);
    assert.equal(followUps2.payload.reminders.length, 1);
    assert.equal(followUps2.payload.reminders[0].due_at, '2026-12-07T03:30:00.000Z');

    // Schedule upcoming interview -> cancels pending follow-up & creates 2h pre-interview reminder
    const autoIntRes = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: autoAppId,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: '2026-12-28',
        scheduled_time: '14:00',
        interviewer_name: 'Recruiter External Should Not Be Emailed',
      },
    });
    assert.equal(autoIntRes.status, 201);
    const autoIntId = autoIntRes.payload.interview.id;

    const pendingFollowUpsAfterInt = await apiRequest(
      baseUrl,
      `/api/reminders?application_id=${autoAppId}&reminder_type=follow_up&status=pending`,
      { token: tokenA }
    );
    assert.equal(pendingFollowUpsAfterInt.status, 200);
    assert.equal(pendingFollowUpsAfterInt.payload.reminders.length, 0);

    const intReminders1 = await apiRequest(
      baseUrl,
      `/api/reminders?interview_id=${autoIntId}&reminder_type=interview&status=pending`,
      { token: tokenA }
    );
    assert.equal(intReminders1.status, 200);
    assert.equal(intReminders1.payload.reminders.length, 1);
    // 2026-12-28 14:00 IST (08:30Z) - 2h = 06:30Z (or clamped to now if start was past; here 2026-12-28 is after Dec 21)
    assert.equal(intReminders1.payload.reminders[0].due_at, '2026-12-28T06:30:00.000Z');

    // Reschedule interview -> updates due_at
    const reschedInt = await apiRequest(baseUrl, `/api/interviews/${autoIntId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { scheduled_date: '2026-12-29', scheduled_time: '16:00' },
    });
    assert.equal(reschedInt.status, 200);

    const intReminders2 = await apiRequest(
      baseUrl,
      `/api/reminders?interview_id=${autoIntId}&reminder_type=interview&status=pending`,
      { token: tokenA }
    );
    assert.equal(intReminders2.status, 200);
    assert.equal(intReminders2.payload.reminders.length, 1);
    assert.equal(intReminders2.payload.reminders[0].due_at, '2026-12-29T08:30:00.000Z');

    // Second interview cancelled -> cancels its pending interview reminder
    const cancelIntCreate = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: tokenA,
      body: {
        application_id: autoAppId,
        interview_type: 'phone',
        status: 'upcoming',
        scheduled_date: '2026-12-30',
        scheduled_time: '11:00',
      },
    });
    assert.equal(cancelIntCreate.status, 201);
    const cancelIntId = cancelIntCreate.payload.interview.id;

    const cancelIntPatch = await apiRequest(baseUrl, `/api/interviews/${cancelIntId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'cancelled' },
    });
    assert.equal(cancelIntPatch.status, 200);

    const cancelledIntRem = await apiRequest(
      baseUrl,
      `/api/reminders?interview_id=${cancelIntId}&status=pending`,
      { token: tokenA }
    );
    assert.equal(cancelledIntRem.status, 200);
    assert.equal(cancelledIntRem.payload.reminders.length, 0);

    // Complete first interview -> cancels interview reminder & creates thank_you reminder
    const completeInt = await apiRequest(baseUrl, `/api/interviews/${autoIntId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'completed' },
    });
    assert.equal(completeInt.status, 200);

    const thankYouRem = await apiRequest(
      baseUrl,
      `/api/reminders?interview_id=${autoIntId}&reminder_type=thank_you&status=pending`,
      { token: tokenA }
    );
    assert.equal(thankYouRem.status, 200);
    assert.equal(thankYouRem.payload.reminders.length, 1);

    // Run scheduler cycle and assert candidate-only email + duplicate safety
    const sentRecipients = [];
    const cycle1 = await runDueRemindersCycle(db, {
      now: new Date('2027-01-01T00:00:00.000Z'),
      sendEmailFn: async (mail) => {
        sentRecipients.push(mail.to);
        return { status: 'dev_logged', messageId: 'dev-1', error: '' };
      },
    });
    assert.ok(cycle1.processedCount >= 1);
    assert.equal(cycle1.notificationsCreated, cycle1.processedCount);
    assert.ok(sentRecipients.every((to) => to === 'alex@example.com'));

    // Second run at same timestamp must create zero duplicates and send zero duplicate emails
    const cycle2 = await runDueRemindersCycle(db, {
      now: new Date('2027-01-01T00:00:00.000Z'),
      sendEmailFn: async (mail) => {
        sentRecipients.push(mail.to);
        return { status: 'dev_logged', messageId: 'dev-dup', error: '' };
      },
    });
    assert.equal(cycle2.processedCount, 0);
    assert.equal(cycle2.notificationsCreated, 0);

    logPass('Automated follow-up, interview, thank-you reminders & duplicate-safe scheduler');
  }

  // 12. Custom reminders CRUD, notifications unread_only/read/read-all & multi-user isolation
  {
    const customRemCreate = await apiRequest(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Send portfolio link to hiring manager',
        message: 'Include architecture case study',
        reminder_type: 'custom',
        due_date: '2026-12-22',
        due_time: '10:30',
        application_id: autoAppId,
      },
    });
    assert.equal(customRemCreate.status, 201);
    const customRemId = customRemCreate.payload.reminder.id;
    assert.equal(customRemCreate.payload.reminder.due_at, '2026-12-22T05:00:00.000Z');
    assert.equal(customRemCreate.payload.reminder.company, 'Reminder Flow Corp');

    const customRemPatch = await apiRequest(baseUrl, `/api/reminders/${customRemId}`, {
      method: 'PATCH',
      token: tokenA,
      body: {
        title: 'Sent portfolio link',
        status: 'completed',
      },
    });
    assert.equal(customRemPatch.status, 200);
    assert.equal(customRemPatch.payload.reminder.title, 'Sent portfolio link');
    assert.equal(customRemPatch.payload.reminder.status, 'completed');

    // Trigger custom/due notifications check & unread filtering
    const notifListAll = await apiRequest(baseUrl, '/api/notifications?limit=30', {
      token: tokenA,
    });
    assert.equal(notifListAll.status, 200);
    assert.ok(notifListAll.payload.notifications.length >= 1);
    assert.ok(notifListAll.payload.unreadCount >= 1);
    const firstNotifId = notifListAll.payload.notifications[0].id;

    // Create a second notification via scheduler so we test partial unread_only + read-all
    await apiRequest(baseUrl, '/api/reminders', {
      method: 'POST',
      token: tokenA,
      body: {
        title: 'Second due reminder for unread filter check',
        due_date: '2026-12-20',
        due_time: '09:00',
      },
    });
    await runDueRemindersCycle(db, { now: new Date('2026-12-25T00:00:00.000Z') });

    const unreadCountBefore = await apiRequest(baseUrl, '/api/notifications/unread-count', {
      token: tokenA,
    });
    assert.equal(unreadCountBefore.status, 200);
    assert.ok(unreadCountBefore.payload.unreadCount >= 2);

    const markOneRead = await apiRequest(baseUrl, `/api/notifications/${firstNotifId}/read`, {
      method: 'PATCH',
      token: tokenA,
    });
    assert.equal(markOneRead.status, 200);
    assert.equal(markOneRead.payload.notification.is_read, true);
    assert.equal(markOneRead.payload.unreadCount, unreadCountBefore.payload.unreadCount - 1);

    const unreadOnlyRes = await apiRequest(
      baseUrl,
      '/api/notifications?unread_only=true&limit=30',
      { token: tokenA }
    );
    assert.equal(unreadOnlyRes.status, 200);
    assert.ok(unreadOnlyRes.payload.notifications.length >= 1);
    assert.ok(
      unreadOnlyRes.payload.notifications.every((n) => n.is_read === false),
      'GET /api/notifications?unread_only=true must return only unread notifications'
    );
    assert.ok(
      !unreadOnlyRes.payload.notifications.some((n) => n.id === firstNotifId),
      'Read notification must not appear in unread_only=true list'
    );

    const markAllRes = await apiRequest(baseUrl, '/api/notifications/read-all', {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(markAllRes.status, 200);
    assert.equal(markAllRes.payload.unreadCount, 0);

    // Multi-user isolation for reminders & notifications
    const remindersB = await apiRequest(baseUrl, '/api/reminders', { token: tokenB });
    assert.equal(remindersB.status, 200);
    assert.equal(remindersB.payload.reminders.length, 0);

    const notifsB = await apiRequest(baseUrl, '/api/notifications', { token: tokenB });
    assert.equal(notifsB.status, 200);
    assert.equal(notifsB.payload.notifications.length, 0);
    assert.equal(notifsB.payload.unreadCount, 0);

    const unauthRemB = await apiRequest(baseUrl, `/api/reminders/${customRemId}`, {
      method: 'PATCH',
      token: tokenB,
      body: { status: 'cancelled' },
    });
    assert.equal(unauthRemB.status, 404);
    assertErrorShape(unauthRemB.payload, 'NOT_FOUND');

    const unauthNotifB = await apiRequest(baseUrl, `/api/notifications/${firstNotifId}/read`, {
      method: 'PATCH',
      token: tokenB,
    });
    assert.equal(unauthNotifB.status, 404);
    assertErrorShape(unauthNotifB.payload, 'NOT_FOUND');

    const delCustomRem = await apiRequest(baseUrl, `/api/reminders/${customRemId}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delCustomRem.status, 200);
    assert.equal(delCustomRem.payload.message, 'Reminder deleted');
    assert.equal(delCustomRem.payload.id, customRemId);

    logPass('Custom reminders CRUD, unread_only filtering, mark-read, and multi-user isolation');
  }

  // 13. Phase 3 non-destructive 004_documents migration on seeded Phases 0–2 DB
  {
    const phase012DbPath = path.join(tempDir, 'phase012-upgrade.db');
    const phase012Db = new DatabaseSync(phase012DbPath);
    try {
      phase012Db.exec('PRAGMA foreign_keys = ON;');
      phase012Db.exec(`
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
          status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite')),
          salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
          salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_status TEXT CHECK (from_status IS NULL OR from_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          to_status TEXT NOT NULL CHECK (to_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          note TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE interviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_type TEXT NOT NULL CHECK (interview_type IN ('phone', 'video', 'technical', 'behavioral', 'hr', 'final')),
          status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'missed', 'cancelled')),
          scheduled_date TEXT NOT NULL,
          scheduled_time TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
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
          reminder_type TEXT NOT NULL CHECK (reminder_type IN ('follow_up', 'interview', 'thank_you', 'custom')),
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'triggered', 'completed', 'cancelled')),
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          due_at TEXT NOT NULL,
          dedupe_key TEXT,
          email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'dev_logged', 'skipped', 'failed')),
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
          type TEXT NOT NULL CHECK (type IN ('follow_up', 'interview', 'thank_you', 'custom', 'system')),
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          dedupe_key TEXT,
          is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
          read_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(user_id, dedupe_key)
        );
      `);
      phase012Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('001_initial_schema');
      phase012Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('002_interviews');
      phase012Db
        .prepare('INSERT INTO schema_migrations (version) VALUES (?)')
        .run('003_timezone_reminders_notifications');
      phase012Db
        .prepare('INSERT INTO users (name, email, password_hash, timezone) VALUES (?, ?, ?, ?)')
        .run('Phase2 User', 'phase2@example.com', 'hashed-secret', 'Asia/Kolkata');
      phase012Db
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(1, 'Phase2 Corp', 'Senior Engineer', 'Applied');

      const docMigration = runMigrations(phase012Db);
      assert.equal(docMigration.applied, true);
      assert.deepEqual(docMigration.appliedVersions, [
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]);

      const repeatDocMigration = runMigrations(phase012Db);
      assert.equal(repeatDocMigration.applied, false);

      const keptUser = phase012Db.prepare('SELECT email FROM users WHERE id = 1').get();
      const keptApp = phase012Db.prepare('SELECT company, status FROM job_applications WHERE id = 1').get();
      assert.equal(keptUser.email, 'phase2@example.com');
      assert.equal(keptApp.company, 'Phase2 Corp');
      assert.equal(keptApp.status, 'Applied');

      const docIndexes = phase012Db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('documents', 'document_versions', 'application_documents')"
        )
        .all()
        .map((r) => r.name);
      for (const expectedIdx of [
        'idx_documents_user_type_updated',
        'idx_documents_user_default_resume',
        'idx_document_versions_doc_ver',
        'idx_application_documents_app_id',
        'idx_application_documents_doc_id',
        'idx_application_documents_user_id',
      ]) {
        assert.ok(docIndexes.includes(expectedIdx), `Missing index ${expectedIdx}`);
      }
    } finally {
      phase012Db.close();
    }

    logPass('Phase 3 non-destructive 004_documents migration preserves Phases 0–2 data');
  }

  // 14. Phase 3 Documents API, Upload Security, Versioning, Linking & Isolation
  {
    const uploadMultipart = async (urlPath, { token, fields = {}, file }) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) {
        if (v !== undefined && v !== null) {
          form.append(k, String(v));
        }
      }
      if (file) {
        const blob = new Blob([file.bytes], { type: file.mime });
        form.append('file', blob, file.filename);
      }

      const headers = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method: 'POST',
        headers,
        body: form,
      });
      const payload = await res.json().catch(() => null);
      return { status: res.status, headers: res.headers, payload };
    };

    const unauthDocs = await apiRequest(baseUrl, '/api/documents');
    assert.equal(unauthDocs.status, 401);
    assertErrorShape(unauthDocs.payload, 'UNAUTHORIZED');

    // Spoofed .exe renamed to .pdf must fail 400 and leave zero orphan files on disk
    const filesBeforeInvalid = fs.existsSync(tempUploadDir) ? fs.readdirSync(tempUploadDir).length : 0;
    const spoofedPdf = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: { document_type: 'resume', name: 'Spoofed Resume' },
      file: {
        filename: 'malware.pdf',
        mime: 'application/pdf',
        bytes: Buffer.from('MZ\x90\x00This is an executable not a PDF'),
      },
    });
    assert.equal(spoofedPdf.status, 400);
    assertErrorShape(spoofedPdf.payload, 'VALIDATION_ERROR');
    assert.equal(
      fs.existsSync(tempUploadDir) ? fs.readdirSync(tempUploadDir).length : 0,
      filesBeforeInvalid,
      'Spoofed PDF upload must not leave orphan file on disk'
    );

    // Unsupported extension (.js) rejected
    const badExt = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: { document_type: 'resume' },
      file: {
        filename: 'script.js',
        mime: 'application/javascript',
        bytes: Buffer.from('console.log(1);'),
      },
    });
    assert.equal(badExt.status, 400);
    assertErrorShape(badExt.payload, 'VALIDATION_ERROR');

    // Oversized file (> 5 MB) rejected via MulterError -> 400 VALIDATION_ERROR
    const oversizedBuf = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.alloc(5 * 1024 * 1024 + 64, 0x41),
    ]);
    const oversizedRes = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: { document_type: 'resume' },
      file: {
        filename: 'huge-resume.pdf',
        mime: 'application/pdf',
        bytes: oversizedBuf,
      },
    });
    assert.equal(oversizedRes.status, 400);
    assertErrorShape(oversizedRes.payload, 'VALIDATION_ERROR');
    assert.equal(oversizedRes.payload.error.details[0].field, 'file');

    // Cover letter marked is_default=true rejected
    const defaultCoverRes = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: {
        document_type: 'cover_letter',
        name: 'Invalid Default Cover',
        is_default: 'true',
      },
      file: {
        filename: 'cover.txt',
        mime: 'text/plain',
        bytes: Buffer.from('Hello hiring team!'),
      },
    });
    assert.equal(defaultCoverRes.status, 400);
    assertErrorShape(defaultCoverRes.payload, 'VALIDATION_ERROR');
    assert.equal(
      fs.existsSync(tempUploadDir) ? fs.readdirSync(tempUploadDir).length : 0,
      filesBeforeInvalid,
      'Zod-rejected cover letter upload must clean up uploaded file'
    );

    // Valid PDF resume v1 (default)
    const pdfV1Bytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
    const upResume1 = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: {
        document_type: 'resume',
        name: 'Primary SWE Resume',
        is_default: 'true',
        version_note: 'Initial baseline PDF',
      },
      file: {
        filename: 'swe-resume-v1.pdf',
        mime: 'application/pdf',
        bytes: pdfV1Bytes,
      },
    });
    assert.equal(upResume1.status, 201);
    const resume1Id = upResume1.payload.document.id;
    assert.equal(upResume1.payload.document.is_default, true);
    assert.equal(upResume1.payload.document.current_version, 1);
    assert.equal(upResume1.payload.versions.length, 1);

    // Valid TXT resume (not default initially)
    const upResume2 = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: {
        document_type: 'resume',
        name: 'Platform Resume',
        is_default: 'false',
      },
      file: {
        filename: 'platform-resume.txt',
        mime: 'text/plain',
        bytes: Buffer.from('Platform Engineering Resume v1'),
      },
    });
    assert.equal(upResume2.status, 201);
    const resume2Id = upResume2.payload.document.id;
    assert.equal(upResume2.payload.document.is_default, false);

    // Valid cover letter
    const upCover = await uploadMultipart('/api/documents', {
      token: tokenA,
      fields: {
        document_type: 'cover_letter',
        name: 'Backend Cover Letter',
      },
      file: {
        filename: 'backend-cover.txt',
        mime: 'text/plain',
        bytes: Buffer.from('Dear Hiring Manager, excited to apply.'),
      },
    });
    assert.equal(upCover.status, 201);
    const coverId = upCover.payload.document.id;

    // POST /:id/default on cover_letter -> 400; on resume2 -> atomically switches default
    const coverDefaultAction = await apiRequest(baseUrl, `/api/documents/${coverId}/default`, {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(coverDefaultAction.status, 400);
    assertErrorShape(coverDefaultAction.payload, 'VALIDATION_ERROR');

    const switchDefault = await apiRequest(baseUrl, `/api/documents/${resume2Id}/default`, {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(switchDefault.status, 200);
    assert.equal(switchDefault.payload.document.is_default, true);

    const checkResume1 = await apiRequest(baseUrl, `/api/documents/${resume1Id}`, { token: tokenA });
    assert.equal(checkResume1.status, 200);
    assert.equal(checkResume1.payload.document.is_default, false);

    // Rename & filter/search
    const renameRes = await apiRequest(baseUrl, `/api/documents/${resume1Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { name: 'Core Backend Resume' },
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.payload.document.name, 'Core Backend Resume');

    const searchDocs = await apiRequest(
      baseUrl,
      '/api/documents?document_type=resume&search=Core',
      { token: tokenA }
    );
    assert.equal(searchDocs.status, 200);
    assert.equal(searchDocs.payload.documents.length, 1);
    assert.equal(searchDocs.payload.documents[0].id, resume1Id);

    const defaultOnly = await apiRequest(baseUrl, '/api/documents?is_default=true', {
      token: tokenA,
    });
    assert.equal(defaultOnly.status, 200);
    assert.equal(defaultOnly.payload.documents.length, 1);
    assert.equal(defaultOnly.payload.documents[0].id, resume2Id);

    // Link documents via POST /api/applications (document_ids)
    const docAppCreate = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'DocLink Systems',
        role_title: 'Staff Backend Engineer',
        status: 'Saved',
        document_ids: [resume1Id, coverId],
      },
    });
    assert.equal(docAppCreate.status, 201);
    const docAppId = docAppCreate.payload.application.id;

    // Upload new version of resume1 -> increments current_version without breaking app link
    const pdfV2Bytes = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog /V 2 >>\nendobj\n%%EOF\n');
    const addVerRes = await uploadMultipart(`/api/documents/${resume1Id}/versions`, {
      token: tokenA,
      fields: { version_note: 'Added production scale metrics' },
      file: {
        filename: 'swe-resume-v2.pdf',
        mime: 'application/pdf',
        bytes: pdfV2Bytes,
      },
    });
    assert.equal(addVerRes.status, 201);
    assert.equal(addVerRes.payload.document.current_version, 2);
    assert.equal(addVerRes.payload.version.version_number, 2);
    assert.equal(addVerRes.payload.versions.length, 2);

    const appDetailAfterVer = await apiRequest(baseUrl, `/api/applications/${docAppId}`, {
      token: tokenA,
    });
    assert.equal(appDetailAfterVer.status, 200);
    assert.equal(appDetailAfterVer.payload.documents.length, 2);

    // Download v1 and latest (v2) with attachment + nosniff headers
    const dlV1 = await fetch(`${baseUrl}/api/documents/${resume1Id}/download?version=1`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dlV1.status, 200);
    assert.equal(dlV1.headers.get('content-type'), 'application/pdf');
    assert.match(dlV1.headers.get('content-disposition') || '', /attachment; filename="swe-resume-v1\.pdf"/);
    assert.equal(dlV1.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await dlV1.arrayBuffer()), pdfV1Bytes);

    const dlLatest = await fetch(`${baseUrl}/api/documents/${resume1Id}/download`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(dlLatest.status, 200);
    assert.match(dlLatest.headers.get('content-disposition') || '', /attachment; filename="swe-resume-v2\.pdf"/);
    assert.deepEqual(Buffer.from(await dlLatest.arrayBuffer()), pdfV2Bytes);

    // Attach / detach / PATCH document_ids
    const attachResume2 = await apiRequest(baseUrl, `/api/applications/${docAppId}/documents`, {
      method: 'POST',
      token: tokenA,
      body: { document_id: resume2Id },
    });
    assert.equal(attachResume2.status, 201);
    assert.equal(attachResume2.payload.documents.length, 3);

    const detachCover = await apiRequest(
      baseUrl,
      `/api/applications/${docAppId}/documents/${coverId}`,
      {
        method: 'DELETE',
        token: tokenA,
      }
    );
    assert.equal(detachCover.status, 200);
    assert.equal(detachCover.payload.documents.length, 2);

    const patchDocIds = await apiRequest(baseUrl, `/api/applications/${docAppId}`, {
      method: 'PATCH',
      token: tokenA,
      body: { document_ids: [resume1Id] },
    });
    assert.equal(patchDocIds.status, 200);

    const listAppDocs = await apiRequest(baseUrl, `/api/applications/${docAppId}/documents`, {
      token: tokenA,
    });
    assert.equal(listAppDocs.status, 200);
    assert.equal(listAppDocs.payload.documents.length, 1);
    assert.equal(listAppDocs.payload.documents[0].id, resume1Id);

    // Multi-user 404 isolation for documents & app-document linking
    const docsB = await apiRequest(baseUrl, '/api/documents', { token: tokenB });
    assert.equal(docsB.status, 200);
    assert.equal(docsB.payload.documents.length, 0);

    for (const check of [
      { route: `/api/documents/${resume1Id}`, method: 'GET' },
      { route: `/api/documents/${resume1Id}`, method: 'PATCH', body: { name: 'Hijack' } },
      { route: `/api/documents/${resume1Id}/default`, method: 'POST' },
      { route: `/api/documents/${resume1Id}/download`, method: 'GET' },
      { route: `/api/documents/${resume1Id}`, method: 'DELETE' },
      { route: `/api/applications/${docAppId}/documents`, method: 'GET' },
      { route: `/api/applications/${docAppId}/documents`, method: 'POST', body: { document_id: resume1Id } },
      { route: `/api/applications/${docAppId}/documents/${resume1Id}`, method: 'DELETE' },
    ]) {
      const isoDoc = await apiRequest(baseUrl, check.route, {
        method: check.method,
        token: tokenB,
        body: check.body,
      });
      assert.equal(isoDoc.status, 404, `Expected 404 for User B ${check.method} ${check.route}`);
      assertErrorShape(isoDoc.payload, 'NOT_FOUND');
    }

    // User A linking User B's document fails 404
    const upDocB = await uploadMultipart('/api/documents', {
      token: tokenB,
      fields: { document_type: 'resume', name: 'Taylor Resume' },
      file: {
        filename: 'taylor.txt',
        mime: 'text/plain',
        bytes: Buffer.from('Taylor resume content'),
      },
    });
    assert.equal(upDocB.status, 201);
    const docBId = upDocB.payload.document.id;

    const crossAttach = await apiRequest(baseUrl, `/api/applications/${docAppId}/documents`, {
      method: 'POST',
      token: tokenA,
      body: { document_id: docBId },
    });
    assert.equal(crossAttach.status, 404);
    assertErrorShape(crossAttach.payload, 'NOT_FOUND');

    // Delete resume1 -> deletes DB rows + both version files on disk, leaving docAppId intact!
    const filesBeforeDelete = fs.readdirSync(tempUploadDir).length;
    const delResume1 = await apiRequest(baseUrl, `/api/documents/${resume1Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delResume1.status, 200);
    assert.equal(delResume1.payload.message, 'Document deleted');
    assert.equal(
      fs.readdirSync(tempUploadDir).length,
      filesBeforeDelete - 2,
      'Deleting 2-version document must unlink both stored files from disk'
    );

    const appStillIntact = await apiRequest(baseUrl, `/api/applications/${docAppId}`, {
      token: tokenA,
    });
    assert.equal(appStillIntact.status, 200);
    assert.equal(appStillIntact.payload.application.company, 'DocLink Systems');
    assert.equal(appStillIntact.payload.documents.length, 0);

    logPass('Phase 3 documents upload, magic-byte check, versioning, download, linking, isolation & delete');
  }

  // 15. Phase 4 non-destructive 005_recruiter_contacts migration on seeded Phases 0–3 DB
  {
    const phase0123DbPath = path.join(tempDir, 'phase0123-upgrade.db');
    const phase0123Db = new DatabaseSync(phase0123DbPath);
    try {
      phase0123Db.exec('PRAGMA foreign_keys = ON;');
      phase0123Db.exec(`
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
          status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite')),
          salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
          salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE status_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          from_status TEXT CHECK (from_status IS NULL OR from_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          to_status TEXT NOT NULL CHECK (to_status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          note TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
        CREATE TABLE interviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          interview_type TEXT NOT NULL CHECK (interview_type IN ('phone', 'video', 'technical', 'behavioral', 'hr', 'final')),
          status TEXT NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'completed', 'missed', 'cancelled')),
          scheduled_date TEXT NOT NULL,
          scheduled_time TEXT NOT NULL,
          duration_minutes INTEGER NOT NULL DEFAULT 45 CHECK (duration_minutes >= 5 AND duration_minutes <= 480),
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
          reminder_type TEXT NOT NULL CHECK (reminder_type IN ('follow_up', 'interview', 'thank_you', 'custom')),
          status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'triggered', 'completed', 'cancelled')),
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          due_at TEXT NOT NULL,
          dedupe_key TEXT,
          email_status TEXT NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'dev_logged', 'skipped', 'failed')),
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
          type TEXT NOT NULL CHECK (type IN ('follow_up', 'interview', 'thank_you', 'custom', 'system')),
          title TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          dedupe_key TEXT,
          is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
          read_at TEXT,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(user_id, dedupe_key)
        );
        CREATE TABLE documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          document_type TEXT NOT NULL CHECK (document_type IN ('resume', 'cover_letter')),
          is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
          current_version INTEGER NOT NULL DEFAULT 1 CHECK (current_version >= 1),
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          CHECK (document_type = 'resume' OR is_default = 0)
        );
        CREATE TABLE document_versions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          version_number INTEGER NOT NULL CHECK (version_number >= 1),
          original_filename TEXT NOT NULL,
          stored_filename TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL CHECK (file_size > 0),
          version_note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(document_id, version_number)
        );
        CREATE TABLE application_documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          application_id INTEGER NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
          document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
          linked_version INTEGER,
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          UNIQUE(application_id, document_id)
        );
      `);
      phase0123Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('001_initial_schema');
      phase0123Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('002_interviews');
      phase0123Db
        .prepare('INSERT INTO schema_migrations (version) VALUES (?)')
        .run('003_timezone_reminders_notifications');
      phase0123Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('004_documents');
      phase0123Db
        .prepare('INSERT INTO users (name, email, password_hash, timezone) VALUES (?, ?, ?, ?)')
        .run('Phase3 User', 'phase3@example.com', 'hashed-secret', 'Asia/Kolkata');
      phase0123Db
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(1, 'Phase3 Corp', 'Principal Engineer', 'Interviewing');

      const crmMigration = runMigrations(phase0123Db);
      assert.equal(crmMigration.applied, true);
      assert.deepEqual(crmMigration.appliedVersions, [
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]);

      const repeatCrmMigration = runMigrations(phase0123Db);
      assert.equal(repeatCrmMigration.applied, false);

      const keptUser = phase0123Db.prepare('SELECT email FROM users WHERE id = 1').get();
      const keptApp = phase0123Db.prepare('SELECT company FROM job_applications WHERE id = 1').get();
      assert.equal(keptUser.email, 'phase3@example.com');
      assert.equal(keptApp.company, 'Phase3 Corp');

      const remCols = phase0123Db.prepare('PRAGMA table_info(reminders)').all().map((c) => c.name);
      const notifCols = phase0123Db
        .prepare('PRAGMA table_info(notifications)')
        .all()
        .map((c) => c.name);
      assert.ok(remCols.includes('contact_id'));
      assert.ok(notifCols.includes('contact_id'));

      const crmIndexes = phase0123Db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('recruiter_contacts', 'recruiter_interactions', 'application_contacts', 'reminders', 'notifications')"
        )
        .all()
        .map((r) => r.name);
      for (const expectedIdx of [
        'idx_recruiter_contacts_user_status',
        'idx_recruiter_contacts_user_followup',
        'idx_recruiter_interactions_contact_date',
        'idx_application_contacts_app_id',
        'idx_application_contacts_contact_id',
        'idx_reminders_contact_id',
        'idx_notifications_contact_id',
      ]) {
        assert.ok(crmIndexes.includes(expectedIdx), `Missing index ${expectedIdx}`);
      }
    } finally {
      phase0123Db.close();
    }

    logPass('Phase 4 non-destructive 005_recruiter_contacts migration preserves Phases 0–3 data');
  }

  // 16. Phase 4 Recruiter CRM (/api/contacts & /api/applications/:id/contacts), Reminders & Isolation
  {
    const unauthContacts = await apiRequest(baseUrl, '/api/contacts');
    assert.equal(unauthContacts.status, 401);
    assertErrorShape(unauthContacts.payload, 'UNAUTHORIZED');

    const unauthUpcomingContacts = await apiRequest(baseUrl, '/api/contacts/upcoming');
    assert.equal(unauthUpcomingContacts.status, 401);
    assertErrorShape(unauthUpcomingContacts.payload, 'UNAUTHORIZED');

    const badContact = await apiRequest(baseUrl, '/api/contacts', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Bad Contact',
        company: 'Acme',
        email: 'not-an-email',
        linkedin_url: 'ftp://bad-url',
      },
    });
    assert.equal(badContact.status, 400);
    assertErrorShape(badContact.payload, 'VALIDATION_ERROR');

    // Clear unread notifications from earlier checks so we verify exact count from contact follow-up
    await apiRequest(baseUrl, '/api/notifications/read-all', { method: 'POST', token: tokenA });

    const futureFollowUp1 = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
    const futureFollowUp2 = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
    const contactAppRes = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'CRM Pipeline Co',
        role_title: 'Staff Backend Engineer',
        status: 'Interviewing',
      },
    });
    assert.equal(contactAppRes.status, 201);
    const contactAppId = contactAppRes.payload.application.id;

    // Create recruiter contact with next_follow_up_date -> auto-creates 09:00 IST follow_up reminder
    const createContact1 = await apiRequest(baseUrl, '/api/contacts', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Priya Nair',
        company: 'CRM Pipeline Co',
        designation: 'Senior Technical Recruiter',
        email: 'priya.recruiter@external.example',
        phone: '+1 555-0142',
        linkedin_url: 'https://linkedin.com/in/priya-nair',
        status: 'waiting_reply',
        next_follow_up_date: futureFollowUp1,
        notes: 'Met after initial system design screening',
        application_ids: [contactAppId],
      },
    });
    assert.equal(createContact1.status, 201);
    const contact1Id = createContact1.payload.contact.id;
    assert.equal(createContact1.payload.contact.linkedApplicationsCount, 1);

    // Create second contact for archive/cancel test
    const createContact2 = await apiRequest(baseUrl, '/api/contacts', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Derek Cole',
        company: 'Archive Corp',
        status: 'active',
        next_follow_up_date: futureFollowUp2,
      },
    });
    assert.equal(createContact2.status, 201);
    const contact2Id = createContact2.payload.contact.id;

    // Verify GET /api/contacts filters & GET /api/contacts/upcoming
    const listFiltered = await apiRequest(
      baseUrl,
      '/api/contacts?search=Priya&status=waiting_reply&upcoming_follow_up=true',
      { token: tokenA }
    );
    assert.equal(listFiltered.status, 200);
    assert.equal(listFiltered.payload.contacts.length, 1);
    assert.equal(listFiltered.payload.contacts[0].id, contact1Id);

    const upcomingContacts = await apiRequest(baseUrl, '/api/contacts/upcoming?limit=5', {
      token: tokenA,
    });
    assert.equal(upcomingContacts.status, 200);
    assert.equal(upcomingContacts.payload.contacts.length, 2);
    assert.equal(upcomingContacts.payload.contacts[0].id, contact1Id);

    // Verify contact follow-up reminder created with contact_id & 09:00 Asia/Kolkata
    const contactReminders1 = db
      .prepare(
        "SELECT * FROM reminders WHERE user_id = ? AND contact_id = ? AND status = 'pending'"
      )
      .all(userAId, contact1Id);
    assert.equal(contactReminders1.length, 1);
    assert.equal(contactReminders1[0].reminder_type, 'follow_up');
    assert.ok(contactReminders1[0].due_at.endsWith('T03:30:00.000Z'));

    // Reschedule follow-up date -> cancels old reminder, schedules new one
    const patchFollowUp = await apiRequest(baseUrl, `/api/contacts/${contact1Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { next_follow_up_date: '2026-12-23' },
    });
    assert.equal(patchFollowUp.status, 200);

    const contactReminders2 = db
      .prepare(
        "SELECT * FROM reminders WHERE user_id = ? AND contact_id = ? AND status = 'pending'"
      )
      .all(userAId, contact1Id);
    assert.equal(contactReminders2.length, 1);
    assert.equal(contactReminders2[0].due_at, '2026-12-23T03:30:00.000Z');

    // Archiving contact2 cancels its pending follow-up reminder
    const archiveContact2 = await apiRequest(baseUrl, `/api/contacts/${contact2Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'archived' },
    });
    assert.equal(archiveContact2.status, 200);
    const archivedPending = db
      .prepare(
        "SELECT COUNT(*) AS count FROM reminders WHERE user_id = ? AND contact_id = ? AND status = 'pending'"
      )
      .get(userAId, contact2Id);
    assert.equal(Number(archivedPending.count), 0);

    // Run scheduler at 2026-12-23T04:00Z -> creates 1 notification, emails ONLY user.email (NEVER recruiter email!)
    const crmRecipients = [];
    const crmCycle1 = await runDueRemindersCycle(db, {
      now: new Date('2026-12-23T04:00:00.000Z'),
      sendEmailFn: async (mail) => {
        crmRecipients.push(mail.to);
        return { status: 'dev_logged', messageId: 'crm-1', error: '' };
      },
    });
    assert.ok(crmCycle1.processedCount >= 1);
    assert.ok(crmRecipients.every((to) => to === 'alex@example.com'));
    assert.ok(!crmRecipients.includes('priya.recruiter@external.example'));

    const crmCycle2 = await runDueRemindersCycle(db, {
      now: new Date('2026-12-23T04:00:00.000Z'),
      sendEmailFn: async (mail) => {
        crmRecipients.push(mail.to);
        return { status: 'dev_logged', messageId: 'crm-dup', error: '' };
      },
    });
    assert.equal(crmCycle2.processedCount, 0);
    assert.equal(crmCycle2.notificationsCreated, 0);

    // Log interaction & delete interaction
    const logIntRes = await apiRequest(baseUrl, `/api/contacts/${contact1Id}/interactions`, {
      method: 'POST',
      token: tokenA,
      body: {
        interaction_type: 'email',
        summary: 'Sent portfolio follow-up',
        notes: 'Shared system design writeup',
        interaction_date: '2026-12-22',
        application_id: contactAppId,
      },
    });
    assert.equal(logIntRes.status, 201);
    const interactionId = logIntRes.payload.interaction.id;
    assert.equal(logIntRes.payload.contact.last_contacted_at, '2026-12-22');
    assert.equal(logIntRes.payload.contact.interactionsCount, 1);

    const detailContact1 = await apiRequest(baseUrl, `/api/contacts/${contact1Id}`, {
      token: tokenA,
    });
    assert.equal(detailContact1.status, 200);
    assert.equal(detailContact1.payload.interactions.length, 1);
    assert.equal(detailContact1.payload.linkedApplications.length, 1);

    const delInteraction = await apiRequest(
      baseUrl,
      `/api/contacts/${contact1Id}/interactions/${interactionId}`,
      {
        method: 'DELETE',
        token: tokenA,
      }
    );
    assert.equal(delInteraction.status, 200);

    // Application-contact linking endpoints & contact_ids on POST/PATCH /api/applications
    const appWithContacts = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Linked CRM Corp',
        role_title: 'Lead Engineer',
        status: 'Saved',
        contact_ids: [contact1Id],
      },
    });
    assert.equal(appWithContacts.status, 201);
    const linkedApp2Id = appWithContacts.payload.application.id;

    const appDetailContacts = await apiRequest(baseUrl, `/api/applications/${linkedApp2Id}`, {
      token: tokenA,
    });
    assert.equal(appDetailContacts.status, 200);
    assert.equal(appDetailContacts.payload.contacts.length, 1);
    assert.equal(appDetailContacts.payload.contacts[0].id, contact1Id);

    const attachContact2 = await apiRequest(
      baseUrl,
      `/api/applications/${linkedApp2Id}/contacts`,
      {
        method: 'POST',
        token: tokenA,
        body: { contact_id: contact2Id },
      }
    );
    assert.equal(attachContact2.status, 201);
    assert.equal(attachContact2.payload.contacts.length, 2);

    const detachContact2 = await apiRequest(
      baseUrl,
      `/api/applications/${linkedApp2Id}/contacts/${contact2Id}`,
      {
        method: 'DELETE',
        token: tokenA,
      }
    );
    assert.equal(detachContact2.status, 200);
    assert.equal(detachContact2.payload.contacts.length, 1);

    const patchAppContacts = await apiRequest(baseUrl, `/api/applications/${linkedApp2Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { contact_ids: [contact2Id] },
    });
    assert.equal(patchAppContacts.status, 200);
    const listedAppContacts = await apiRequest(
      baseUrl,
      `/api/applications/${linkedApp2Id}/contacts`,
      { token: tokenA }
    );
    assert.equal(listedAppContacts.status, 200);
    assert.equal(listedAppContacts.payload.contacts.length, 1);
    assert.equal(listedAppContacts.payload.contacts[0].id, contact2Id);

    // Multi-user 404 isolation for contacts & application-contact links
    const contactsB = await apiRequest(baseUrl, '/api/contacts', { token: tokenB });
    assert.equal(contactsB.status, 200);
    assert.equal(contactsB.payload.contacts.length, 0);

    for (const check of [
      { route: `/api/contacts/${contact1Id}`, method: 'GET' },
      { route: `/api/contacts/${contact1Id}`, method: 'PATCH', body: { name: 'Hijack' } },
      { route: `/api/contacts/${contact1Id}`, method: 'DELETE' },
      {
        route: `/api/contacts/${contact1Id}/interactions`,
        method: 'POST',
        body: { interaction_type: 'call', summary: 'Unauthorized' },
      },
      { route: `/api/applications/${linkedApp2Id}/contacts`, method: 'GET' },
      {
        route: `/api/applications/${linkedApp2Id}/contacts`,
        method: 'POST',
        body: { contact_id: contact1Id },
      },
      {
        route: `/api/applications/${linkedApp2Id}/contacts/${contact2Id}`,
        method: 'DELETE',
      },
    ]) {
      const isoCrm = await apiRequest(baseUrl, check.route, {
        method: check.method,
        token: tokenB,
        body: check.body,
      });
      assert.equal(isoCrm.status, 404, `Expected 404 for User B ${check.method} ${check.route}`);
      assertErrorShape(isoCrm.payload, 'NOT_FOUND');
    }

    // Delete contact1 -> cleans up reminders/interactions/links and leaves contactAppId intact!
    const delContact1 = await apiRequest(baseUrl, `/api/contacts/${contact1Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delContact1.status, 200);
    assert.equal(delContact1.payload.message, 'Recruiter contact deleted');

    const remainingContactReminders = db
      .prepare('SELECT COUNT(*) AS count FROM reminders WHERE contact_id = ?')
      .get(contact1Id);
    assert.equal(Number(remainingContactReminders.count), 0);

    const parentAppIntact = await apiRequest(baseUrl, `/api/applications/${contactAppId}`, {
      token: tokenA,
    });
    assert.equal(parentAppIntact.status, 200);
    assert.equal(parentAppIntact.payload.application.company, 'CRM Pipeline Co');
    assert.equal(parentAppIntact.payload.contacts.length, 0);

    logPass('Phase 4 Recruiter CRM CRUD, interactions, follow-up reminders, linking & isolation');
  }

  // 17. Phase 5 non-destructive 006_admin_rbac migration on seeded Phases 0–4 DB
  {
    const phase01234DbPath = path.join(tempDir, 'phase01234-upgrade.db');
    const phase01234Db = new DatabaseSync(phase01234DbPath);
    try {
      phase01234Db.exec('PRAGMA foreign_keys = ON;');
      phase01234Db.exec(`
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
          status TEXT NOT NULL DEFAULT 'Saved' CHECK (status IN ('Saved', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn')),
          applied_date TEXT,
          job_url TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          work_mode TEXT NOT NULL DEFAULT 'Remote' CHECK (work_mode IN ('Remote', 'Hybrid', 'Onsite')),
          salary_min INTEGER CHECK (salary_min IS NULL OR salary_min >= 0),
          salary_max INTEGER CHECK (salary_max IS NULL OR salary_max >= 0),
          source TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
        );
      `);
      phase01234Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('001_initial_schema');
      phase01234Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('002_interviews');
      phase01234Db
        .prepare('INSERT INTO schema_migrations (version) VALUES (?)')
        .run('003_timezone_reminders_notifications');
      phase01234Db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run('004_documents');
      phase01234Db
        .prepare('INSERT INTO schema_migrations (version) VALUES (?)')
        .run('005_recruiter_contacts');
      phase01234Db
        .prepare('INSERT INTO users (name, email, password_hash, timezone) VALUES (?, ?, ?, ?)')
        .run('Phase4 Candidate', 'phase4@example.com', 'hashed-secret', 'Asia/Kolkata');
      phase01234Db
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(1, 'Phase4 Corp', 'Staff Engineer', 'Applied');

      const rbacMigration = runMigrations(phase01234Db);
      assert.equal(rbacMigration.applied, true);
      assert.deepEqual(rbacMigration.appliedVersions, [
        '006_admin_rbac',
        '007_email_verification',
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]);

      const repeatRbac = runMigrations(phase01234Db);
      assert.equal(repeatRbac.applied, false);

      const upgradedUser = phase01234Db
        .prepare('SELECT id, email, role, account_status FROM users WHERE id = 1')
        .get();
      assert.equal(upgradedUser.email, 'phase4@example.com');
      assert.equal(upgradedUser.role, 'candidate');
      assert.equal(upgradedUser.account_status, 'active');

      const keptApp = phase01234Db.prepare('SELECT company FROM job_applications WHERE id = 1').get();
      assert.equal(keptApp.company, 'Phase4 Corp');

      const rbacIndexes = phase01234Db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('users', 'admin_audit_logs')"
        )
        .all()
        .map((r) => r.name);
      assert.ok(rbacIndexes.includes('idx_users_role_status'));
      assert.ok(rbacIndexes.includes('idx_admin_audit_logs_created'));
    } finally {
      phase01234Db.close();
    }

    logPass('Phase 5 non-destructive 006_admin_rbac migration preserves Phases 0–4 data');
  }

  // 18. Phase 5 RBAC, Admin Provisioning, Suspension, Self/Last-Admin Protection, Delete & Audit Logs
  {
    // Public registration must ignore/strip role='admin' & account_status='suspended'
    const spoofReg = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Attempted Escalation',
        email: 'candidate-spoof@example.com',
        password: 'CandidatePassword123!',
        role: 'admin',
        account_status: 'suspended',
      },
    });
    assert.equal(spoofReg.status, 201);
    assert.equal(spoofReg.payload.user.role, 'candidate');
    assert.equal(spoofReg.payload.user.account_status, 'active');
    const verifySpoof = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'candidate-spoof@example.com',
        code: emailTransport.getLatestCode('candidate-spoof@example.com'),
      },
    });
    assert.equal(verifySpoof.status, 200);
    const spoofCandidateToken = verifySpoof.payload.token;

    // Candidate cannot access any /api/admin/* endpoint
    for (const check of [
      { route: '/api/admin/stats', method: 'GET' },
      { route: '/api/admin/users', method: 'GET' },
      { route: '/api/admin/audit-logs', method: 'GET' },
      { route: `/api/admin/users/${userAId}/status`, method: 'PATCH', body: { account_status: 'suspended' } },
      { route: `/api/admin/users/${userAId}/role`, method: 'PATCH', body: { role: 'admin' } },
      { route: `/api/admin/users/${userAId}`, method: 'DELETE' },
    ]) {
      const forbidRes = await apiRequest(baseUrl, check.route, {
        method: check.method,
        token: spoofCandidateToken,
        body: check.body,
      });
      assert.equal(forbidRes.status, 403, `Expected 403 for candidate ${check.method} ${check.route}`);
      assertErrorShape(forbidRes.payload, 'FORBIDDEN');
    }

    // Explicit local admin provisioning + audit log
    const provisioned = await provisionAdminUser(db, {
      email: 'admin@example.com',
      password: 'AdminPassword123!',
      name: 'Platform Admin',
    });
    assert.equal(provisioned.created, true);
    assert.equal(provisioned.user.role, 'admin');
    assert.equal(provisioned.user.account_status, 'active');
    assert.equal(provisioned.user.password_hash, undefined);
    assert.equal(provisioned.auditLog.action, 'PROVISION_ADMIN');
    const adminId = provisioned.user.id;

    const adminLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@example.com', password: 'AdminPassword123!' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.payload.user.role, 'admin');
    const adminToken = adminLogin.payload.token;

    // Admin stats, users, and audit logs (with privacy checks)
    const statsRes = await apiRequest(baseUrl, '/api/admin/stats', { token: adminToken });
    assert.equal(statsRes.status, 200);
    assert.ok(statsRes.payload.stats.totalUsers >= 4);
    assert.equal(statsRes.payload.stats.adminUsers, 1);

    const usersRes = await apiRequest(baseUrl, '/api/admin/users?limit=50', { token: adminToken });
    assert.equal(usersRes.status, 200);
    assert.ok(usersRes.payload.users.length >= 4);
    for (const u of usersRes.payload.users) {
      assert.equal(u.password_hash, undefined);
      assert.equal(u.notes, undefined);
      assert.equal(u.questions, undefined);
      assert.equal(u.feedback, undefined);
      assert.equal(u.phone, undefined);
    }

    // Self-protection & last-active-admin protection (409 CONFLICT)
    for (const selfCheck of [
      { route: `/api/admin/users/${adminId}/status`, method: 'PATCH', body: { account_status: 'suspended' } },
      { route: `/api/admin/users/${adminId}/role`, method: 'PATCH', body: { role: 'candidate' } },
      { route: `/api/admin/users/${adminId}`, method: 'DELETE' },
    ]) {
      const selfRes = await apiRequest(baseUrl, selfCheck.route, {
        method: selfCheck.method,
        token: adminToken,
        body: selfCheck.body,
      });
      assert.equal(selfRes.status, 409, `Expected 409 for self-action ${selfCheck.route}`);
      assertErrorShape(selfRes.payload, 'CONFLICT');
    }

    // Find User B (taylor@example.com)
    const taylorSearch = await apiRequest(baseUrl, '/api/admin/users?search=taylor@example.com', {
      token: adminToken,
    });
    assert.equal(taylorSearch.status, 200);
    assert.equal(taylorSearch.payload.users.length, 1);
    const userBId = taylorSearch.payload.users[0].id;

    // Suspend User B -> blocks both login AND existing Bearer JWT (403 ACCOUNT_SUSPENDED)
    const suspendB = await apiRequest(baseUrl, `/api/admin/users/${userBId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { account_status: 'suspended', reason: 'Policy review' },
    });
    assert.equal(suspendB.status, 200);
    assert.equal(suspendB.payload.user.account_status, 'suspended');
    assert.equal(suspendB.payload.auditLog.action, 'SUSPEND_USER');

    const suspendedMe = await apiRequest(baseUrl, '/api/auth/me', { token: tokenB });
    assert.equal(suspendedMe.status, 403);
    assertErrorShape(suspendedMe.payload, 'ACCOUNT_SUSPENDED');

    const suspendedApps = await apiRequest(baseUrl, '/api/applications', { token: tokenB });
    assert.equal(suspendedApps.status, 403);
    assertErrorShape(suspendedApps.payload, 'ACCOUNT_SUSPENDED');

    const suspendedLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'taylor@example.com', password: 'TaylorPassword123!' },
    });
    assert.equal(suspendedLogin.status, 403);
    assertErrorShape(suspendedLogin.payload, 'ACCOUNT_SUSPENDED');

    // Reactivate User B -> restores access
    const activateB = await apiRequest(baseUrl, `/api/admin/users/${userBId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { account_status: 'active', reason: 'Review cleared' },
    });
    assert.equal(activateB.status, 200);
    assert.equal(activateB.payload.user.account_status, 'active');
    assert.equal(activateB.payload.auditLog.action, 'ACTIVATE_USER');

    const restoredMe = await apiRequest(baseUrl, '/api/auth/me', { token: tokenB });
    assert.equal(restoredMe.status, 200);

    // Promote User B to admin, verify last-admin allows demoting User B back to candidate
    const promoteB = await apiRequest(baseUrl, `/api/admin/users/${userBId}/role`, {
      method: 'PATCH',
      token: adminToken,
      body: { role: 'admin', reason: 'Backup admin' },
    });
    assert.equal(promoteB.status, 200);
    assert.equal(promoteB.payload.user.role, 'admin');
    assert.equal(promoteB.payload.auditLog.action, 'PROMOTE_USER');

    const demoteB = await apiRequest(baseUrl, `/api/admin/users/${userBId}/role`, {
      method: 'PATCH',
      token: adminToken,
      body: { role: 'candidate', reason: 'Rotation ended' },
    });
    assert.equal(demoteB.status, 200);
    assert.equal(demoteB.payload.user.role, 'candidate');
    assert.equal(demoteB.payload.auditLog.action, 'DEMOTE_USER');

    // Delete User B -> cleans up User B's uploaded files on disk & records DELETE_USER audit log
    const filesBeforeUserDelete = fs.readdirSync(tempUploadDir).length;
    const deleteB = await apiRequest(baseUrl, `/api/admin/users/${userBId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(deleteB.status, 200);
    assert.equal(deleteB.payload.message, 'User account deleted');
    assert.equal(deleteB.payload.auditLog.action, 'DELETE_USER');
    assert.equal(deleteB.payload.auditLog.target_email, 'taylor@example.com');
    assert.equal(
      fs.readdirSync(tempUploadDir).length,
      filesBeforeUserDelete - 1,
      'Deleting User B must unlink User B uploaded document from disk'
    );

    const deletedMe = await apiRequest(baseUrl, '/api/auth/me', { token: tokenB });
    assert.equal(deletedMe.status, 401);

    const auditLogsRes = await apiRequest(baseUrl, '/api/admin/audit-logs?limit=25', {
      token: adminToken,
    });
    assert.equal(auditLogsRes.status, 200);
    const actionsSeen = auditLogsRes.payload.logs.map((l) => l.action);
    for (const expectedAction of [
      'PROVISION_ADMIN',
      'SUSPEND_USER',
      'ACTIVATE_USER',
      'PROMOTE_USER',
      'DEMOTE_USER',
      'DELETE_USER',
    ]) {
      assert.ok(actionsSeen.includes(expectedAction), `Missing audit action ${expectedAction}`);
    }

    logPass('Phase 5 RBAC, admin provisioning, suspension, self-protection, delete cleanup & audit logs');
  }

  // 19. Phase 6 CSV & PDF Report Exports (auth, validation, formula injection, filters, PDF, isolation & empty datasets)
  {
    const exportRoutes = [
      '/api/exports/applications.csv',
      '/api/exports/applications.pdf',
      '/api/exports/interviews.csv',
      '/api/exports/interviews.pdf',
      '/api/exports/analytics.csv',
      '/api/exports/analytics.pdf',
    ];

    for (const route of exportRoutes) {
      const unauthExport = await apiRawRequest(baseUrl, route);
      assert.equal(unauthExport.status, 401, `Expected 401 for unauthenticated GET ${route}`);
      assertErrorShape(unauthExport.json, 'UNAUTHORIZED');
    }

    const ownerReg = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Export Owner',
        email: 'exports.owner@example.com',
        password: 'ExportPassword123!',
        timezone: 'America/New_York',
      },
    });
    assert.equal(ownerReg.status, 201);
    const verifyOwner = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'exports.owner@example.com',
        code: emailTransport.getLatestCode('exports.owner@example.com'),
      },
    });
    assert.equal(verifyOwner.status, 200);
    const exportOwnerToken = verifyOwner.payload.token;

    const emptyReg = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Export Empty User',
        email: 'exports.empty@example.com',
        password: 'ExportPassword123!',
        timezone: 'UTC',
      },
    });
    assert.equal(emptyReg.status, 201);
    const verifyEmpty = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'exports.empty@example.com',
        code: emailTransport.getLatestCode('exports.empty@example.com'),
      },
    });
    assert.equal(verifyEmpty.status, 200);
    const emptyUserToken = verifyEmpty.payload.token;

    // Invalid query parameters -> 400 VALIDATION_ERROR
    for (const badRoute of [
      '/api/exports/applications.csv?from_date=2026-06-10&to_date=2026-06-01',
      '/api/exports/interviews.pdf?from_date=2026-06-10&to_date=2026-06-01',
      '/api/exports/analytics.csv?months=25',
    ]) {
      const badExport = await apiRawRequest(baseUrl, badRoute, { token: exportOwnerToken });
      assert.equal(badExport.status, 400, `Expected 400 for ${badRoute}`);
      assertErrorShape(badExport.json, 'VALIDATION_ERROR');
    }

    // Seed formula-injection & special-char records for exportOwner
    const app1Res = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: exportOwnerToken,
      body: {
        company: '=CMD("calc")',
        role_title: '+Senior, "Backend" Dev',
        status: 'Interviewing',
        applied_date: '2026-05-10',
        work_mode: 'Remote',
        location: '-NY',
        salary_min: 150000,
        salary_max: 180000,
        notes: '@SUM(A1:A2)\nSecond line',
      },
    });
    assert.equal(app1Res.status, 201);
    const exportApp1Id = app1Res.payload.application.id;

    const app2Res = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: exportOwnerToken,
      body: {
        company: 'Acme 100%_Match Co',
        role_title: 'Platform Engineer',
        status: 'Offer',
        applied_date: '2026-06-05',
        work_mode: 'Hybrid',
        location: 'Boston, MA',
      },
    });
    assert.equal(app2Res.status, 201);
    const exportApp2Id = app2Res.payload.application.id;

    const int1Res = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: exportOwnerToken,
      body: {
        application_id: exportApp1Id,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: '2026-05-20',
        scheduled_time: '14:30',
        duration_minutes: 60,
        interviewer_name: '=HYPERLINK("http://evil")',
        location_or_link: 'https://meet.example.com/1',
        prep_checklist: [{ id: 'chk-1', label: 'Review DSA', done: true }],
        questions: '@ASK(1)',
        notes: 'Good, "solid" round',
      },
    });
    assert.equal(int1Res.status, 201);

    const int2Res = await apiRequest(baseUrl, '/api/interviews', {
      method: 'POST',
      token: exportOwnerToken,
      body: {
        application_id: exportApp2Id,
        interview_type: 'final',
        status: 'completed',
        scheduled_date: '2026-06-12',
        scheduled_time: '10:00',
        duration_minutes: 45,
        interviewer_name: 'Morgan Lee',
      },
    });
    assert.equal(int2Res.status, 201);

    // Applications CSV: headers, formula injection neutralization, special chars, no secret leaks
    const appsCsv = await apiRawRequest(baseUrl, '/api/exports/applications.csv', {
      token: exportOwnerToken,
    });
    assert.equal(appsCsv.status, 200);
    assert.ok((appsCsv.headers.get('content-type') || '').includes('text/csv'));
    assert.match(
      appsCsv.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-applications-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(appsCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(
      appsCsv.text.startsWith(
        'ID,Company,Role Title,Status,Applied Date,Work Mode,Location,Salary Min,Salary Max,Source,Job URL,Notes,Created At,Updated At\r\n'
      )
    );
    assert.ok(appsCsv.text.includes('"\'=CMD(""calc"")"'), 'Formula =CMD must be prefixed with quote and escaped');
    assert.ok(appsCsv.text.includes('"\'+Senior, ""Backend"" Dev"'), 'Formula + with comma/quotes must be escaped');
    assert.ok(appsCsv.text.includes('"\'-NY"'), 'Formula - must be prefixed with quote');
    assert.ok(appsCsv.text.includes('"\'@SUM(A1:A2)\nSecond line"'), 'Formula @ with newline must be escaped');
    assert.equal(appsCsv.text.includes('password_hash'), false);
    assert.equal(appsCsv.text.includes(exportOwnerToken), false);

    // Applications CSV filters (status + LIKE-escaped company + date range, plus search)
    const filteredAppsCsv = await apiRawRequest(
      baseUrl,
      '/api/exports/applications.csv?status=Offer&company=Acme%20100%25_Match&from_date=2026-06-01&to_date=2026-06-30',
      { token: exportOwnerToken }
    );
    assert.equal(filteredAppsCsv.status, 200);
    assert.ok(filteredAppsCsv.text.includes('Acme 100%_Match Co'));
    assert.equal(filteredAppsCsv.text.includes('=CMD'), false);

    const searchAppsCsv = await apiRawRequest(
      baseUrl,
      '/api/exports/applications.csv?search=Platform',
      { token: exportOwnerToken }
    );
    assert.equal(searchAppsCsv.status, 200);
    assert.ok(searchAppsCsv.text.includes('Acme 100%_Match Co'));
    assert.equal(searchAppsCsv.text.includes('=CMD'), false);

    // Applications PDF
    const appsPdf = await apiRawRequest(baseUrl, '/api/exports/applications.pdf?status=Interviewing', {
      token: exportOwnerToken,
    });
    assert.equal(appsPdf.status, 200);
    assert.ok((appsPdf.headers.get('content-type') || '').includes('application/pdf'));
    assert.match(
      appsPdf.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-applications-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(appsPdf.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(appsPdf.buffer.subarray(0, 5).toString('ascii') === '%PDF-', 'Valid PDF magic header expected');

    // Interviews CSV: formula neutralization, checklist progress, filters
    const intsCsv = await apiRawRequest(baseUrl, '/api/exports/interviews.csv', {
      token: exportOwnerToken,
    });
    assert.equal(intsCsv.status, 200);
    assert.ok((intsCsv.headers.get('content-type') || '').includes('text/csv'));
    assert.match(
      intsCsv.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-interviews-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(intsCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(intsCsv.text.includes('"\'=HYPERLINK(""http://evil"")"'));
    assert.ok(intsCsv.text.includes('"\'@ASK(1)"'));
    assert.ok(intsCsv.text.includes('"Good, ""solid"" round"'));
    assert.ok(intsCsv.text.includes('1/1 (Review DSA)'));

    const filteredIntsCsv = await apiRawRequest(
      baseUrl,
      '/api/exports/interviews.csv?status=completed&interview_type=final&from_date=2026-06-01&to_date=2026-06-30&company=Acme',
      { token: exportOwnerToken }
    );
    assert.equal(filteredIntsCsv.status, 200);
    assert.ok(filteredIntsCsv.text.includes('Morgan Lee'));
    assert.equal(filteredIntsCsv.text.includes('HYPERLINK'), false);

    // Interviews PDF
    const intsPdf = await apiRawRequest(baseUrl, '/api/exports/interviews.pdf', {
      token: exportOwnerToken,
    });
    assert.equal(intsPdf.status, 200);
    assert.ok((intsPdf.headers.get('content-type') || '').includes('application/pdf'));
    assert.match(
      intsPdf.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-interviews-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(intsPdf.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(intsPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // Analytics CSV & PDF
    const analyticsCsv = await apiRawRequest(baseUrl, '/api/exports/analytics.csv?months=12', {
      token: exportOwnerToken,
    });
    assert.equal(analyticsCsv.status, 200);
    assert.ok((analyticsCsv.headers.get('content-type') || '').includes('text/csv'));
    assert.match(
      analyticsCsv.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-analytics-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(analyticsCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(analyticsCsv.text.includes('Section,Category,Metric / Period,Count / Value,Extra\r\n'));
    assert.ok(analyticsCsv.text.includes('Summary,Totals,Total Applications,2,'));
    assert.ok(analyticsCsv.text.includes('Monthly Trends,Period,'));

    const analyticsPdf = await apiRawRequest(baseUrl, '/api/exports/analytics.pdf?months=12', {
      token: exportOwnerToken,
    });
    assert.equal(analyticsPdf.status, 200);
    assert.ok((analyticsPdf.headers.get('content-type') || '').includes('application/pdf'));
    assert.match(
      analyticsPdf.headers.get('content-disposition') || '',
      /^attachment; filename="jobtrack-analytics-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(analyticsPdf.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(analyticsPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // Empty dataset handling + strict user isolation for User with 0 records
    for (const csvRoute of [
      '/api/exports/applications.csv',
      '/api/exports/interviews.csv',
    ]) {
      const emptyCsv = await apiRawRequest(baseUrl, csvRoute, { token: emptyUserToken });
      assert.equal(emptyCsv.status, 200);
      assert.equal(emptyCsv.headers.get('x-content-type-options'), 'nosniff');
      const nonEmptyLines = emptyCsv.text.trim().split('\r\n').filter(Boolean);
      assert.equal(nonEmptyLines.length, 1, `Empty dataset ${csvRoute} must emit header row only`);
      assert.equal(emptyCsv.text.includes('Acme'), false);
      assert.equal(emptyCsv.text.includes('CMD'), false);
      assert.equal(emptyCsv.text.includes('Morgan Lee'), false);
    }

    const emptyAnalyticsCsv = await apiRawRequest(baseUrl, '/api/exports/analytics.csv', {
      token: emptyUserToken,
    });
    assert.equal(emptyAnalyticsCsv.status, 200);
    assert.ok(emptyAnalyticsCsv.text.includes('Summary,Totals,Total Applications,0,'));
    assert.equal(emptyAnalyticsCsv.text.includes('Acme'), false);

    for (const pdfRoute of [
      '/api/exports/applications.pdf',
      '/api/exports/interviews.pdf',
      '/api/exports/analytics.pdf',
    ]) {
      const emptyPdf = await apiRawRequest(baseUrl, pdfRoute, { token: emptyUserToken });
      assert.equal(emptyPdf.status, 200);
      assert.equal(emptyPdf.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(emptyPdf.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    }

    logPass(
      'Phase 6 CSV & PDF exports (auth, validation, formula safety, filters, headers, PDFs & isolation)'
    );
  }

  // 20. Frontend production build verification
  {
    execSync('npm --prefix frontend run build', {
      cwd: repoRoot,
      stdio: 'pipe',
    });
    assert.ok(
      fs.existsSync(path.join(repoRoot, 'frontend', 'dist', 'index.html')),
      'frontend/dist/index.html must exist after build'
    );
    logPass('Frontend production build (vite build) succeeded cleanly');
  }

  console.log('\nALL INTEGRATION CHECKS PASSED');
} finally {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
