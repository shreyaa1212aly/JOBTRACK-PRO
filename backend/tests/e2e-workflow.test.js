import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createMockEmailTransport } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-e2e-98765';

const { initDatabase } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

async function apiRequest(baseUrl, route, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  return { status: res.status, data };
}

describe('End-to-End Multi-User HTTP Workflow (Live Server + File SQLite DB)', () => {
  let tempDir;
  let db;
  let emailTransport;
  let server;
  let baseUrl;

  before(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-qa-e2e-'));
    const dbPath = path.join(tempDir, 'e2e.db');
    db = initDatabase(dbPath);
    emailTransport = createMockEmailTransport();
    const app = createApp({ db, emailTransport });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (db && db.isOpen) {
      db.close();
    }
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('completes full multi-user registration, profile/password management, pipeline lifecycle, analytics, and isolation over real HTTP', async () => {
    // 1. Health check
    const health = await apiRequest(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.equal(health.data.database, 'connected');

    // 2. Register User A & update profile + password
    const regA = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Elena Vance',
        email: 'elena@example.com',
        password: 'InitialPassword123',
        target_role: 'Product Engineer',
        location: 'Denver, CO',
      },
    });
    assert.equal(regA.status, 201);
    assert.equal(regA.data.requiresVerification, true);
    assert.equal(regA.data.token, undefined);

    const verifyA = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'elena@example.com',
        code: emailTransport.getLatestCode('elena@example.com'),
      },
    });
    assert.equal(verifyA.status, 200);
    let tokenA = verifyA.data.token;

    const profA = await apiRequest(baseUrl, '/api/auth/profile', {
      method: 'PATCH',
      token: tokenA,
      body: { target_role: 'Senior Product Engineer' },
    });
    assert.equal(profA.status, 200);
    assert.equal(profA.data.user.target_role, 'Senior Product Engineer');

    const pwChange = await apiRequest(baseUrl, '/api/auth/password', {
      method: 'PATCH',
      token: tokenA,
      body: {
        current_password: 'InitialPassword123',
        new_password: 'UpdatedPassword456',
      },
    });
    assert.equal(pwChange.status, 200);

    const reloginA = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'elena@example.com', password: 'UpdatedPassword456' },
    });
    assert.equal(reloginA.status, 200);
    tokenA = reloginA.data.token;

    // 3. Create applications and transition through stages
    const app1 = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Vertex Cloud',
        role_title: 'Senior Product Engineer',
        status: 'Saved',
        work_mode: 'Remote',
        salary_min: 145000,
        salary_max: 175000,
        source: 'Referral',
      },
    });
    assert.equal(app1.status, 201);
    const app1Id = app1.data.application.id;

    const app2 = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenA,
      body: {
        company: 'Summit Robotics',
        role_title: 'Full-Stack Engineer',
        status: 'Applied',
        work_mode: 'Hybrid',
        location: 'Denver, CO',
      },
    });
    assert.equal(app2.status, 201);
    const app2Id = app2.data.application.id;

    // Transition app1: Saved -> Applied -> Interviewing -> Offer
    for (const step of [
      { status: 'Applied', note: 'Submitted referral application' },
      { status: 'Interviewing', note: 'Technical architecture screen' },
      { status: 'Offer', note: 'Received verbal and written offer' },
    ]) {
      const res = await apiRequest(baseUrl, `/api/applications/${app1Id}/status`, {
        method: 'PATCH',
        token: tokenA,
        body: step,
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.application.status, step.status);
    }

    // Reject app2
    const rejectApp2 = await apiRequest(baseUrl, `/api/applications/${app2Id}`, {
      method: 'PATCH',
      token: tokenA,
      body: { status: 'Rejected', status_note: 'Position filled internally' },
    });
    assert.equal(rejectApp2.status, 200);

    // Check history timeline for app1
    const detail1 = await apiRequest(baseUrl, `/api/applications/${app1Id}`, { token: tokenA });
    assert.equal(detail1.status, 200);
    assert.equal(detail1.data.history.length, 4);
    assert.equal(detail1.data.history[0].to_status, 'Offer');

    // Check analytics for User A
    const summaryA = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenA });
    assert.equal(summaryA.status, 200);
    assert.equal(summaryA.data.summary.totalApplications, 2);
    assert.equal(summaryA.data.summary.offerCount, 1);
    assert.equal(summaryA.data.summary.rejectedCount, 1);
    assert.equal(summaryA.data.summary.responseRate, 100);
    assert.equal(summaryA.data.summary.interviewRate, 50);
    assert.equal(summaryA.data.summary.offerRate, 50);

    // 4. Register User B and verify complete isolation
    const regB = await apiRequest(baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Marcus Cole',
        email: 'marcus@example.com',
        password: 'MarcusPassword123',
      },
    });
    assert.equal(regB.status, 201);
    const verifyB = await apiRequest(baseUrl, '/api/auth/verify-email', {
      method: 'POST',
      body: {
        email: 'marcus@example.com',
        code: emailTransport.getLatestCode('marcus@example.com'),
      },
    });
    assert.equal(verifyB.status, 200);
    const tokenB = verifyB.data.token;

    const appB = await apiRequest(baseUrl, '/api/applications', {
      method: 'POST',
      token: tokenB,
      body: {
        company: 'Horizon Data',
        role_title: 'Data Platform Engineer',
        status: 'Applied',
        work_mode: 'Remote',
      },
    });
    assert.equal(appB.status, 201);

    const listB = await apiRequest(baseUrl, '/api/applications', { token: tokenB });
    assert.equal(listB.status, 200);
    assert.equal(listB.data.applications.length, 1);
    assert.equal(listB.data.applications[0].company, 'Horizon Data');

    const crossRead = await apiRequest(baseUrl, `/api/applications/${app1Id}`, { token: tokenB });
    assert.equal(crossRead.status, 404);

    const summaryB = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenB });
    assert.equal(summaryB.status, 200);
    assert.equal(summaryB.data.summary.totalApplications, 1);
    assert.equal(summaryB.data.summary.appliedCount, 1);
    assert.equal(summaryB.data.summary.offerCount, 0);

    // 5. User A deletes app2 and logs out
    const delApp2 = await apiRequest(baseUrl, `/api/applications/${app2Id}`, {
      method: 'DELETE',
      token: tokenA,
    });
    assert.equal(delApp2.status, 200);

    const afterDelSummaryA = await apiRequest(baseUrl, '/api/analytics/summary', { token: tokenA });
    assert.equal(afterDelSummaryA.data.summary.totalApplications, 1);
    assert.equal(afterDelSummaryA.data.summary.offerRate, 100);

    const logoutA = await apiRequest(baseUrl, '/api/auth/logout', {
      method: 'POST',
      token: tokenA,
    });
    assert.equal(logoutA.status, 200);
  });
});

