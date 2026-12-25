import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-suite-12345';

const { initDatabase } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

async function registerTestUser(app, emailTransport, email, name = 'Test User') {
  return registerAndVerifyUser(app, emailTransport, {
    name,
    email,
    password: 'StrongPassword123',
  });
}

describe('Job Applications API (/api/applications)', () => {
  let db;
  let emailTransport;
  let app;
  let userA;
  let userB;

  beforeEach(async () => {
    db = initDatabase(':memory:');
    emailTransport = createMockEmailTransport();
    app = createApp({ db, emailTransport });
    userA = await registerTestUser(app, emailTransport, 'alice@example.com', 'Alice');
    userB = await registerTestUser(app, emailTransport, 'bob@example.com', 'Bob');
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('rejects unauthenticated requests to /api/applications', async () => {
    const listRes = await request(app).get('/api/applications');
    assert.equal(listRes.status, 401);
    assert.equal(listRes.body.error.code, 'UNAUTHORIZED');

    const createRes = await request(app).post('/api/applications').send({
      company: 'Acme',
      role_title: 'Engineer',
    });
    assert.equal(createRes.status, 401);
  });

  it('creates Saved and Applied applications with transactional initial status_history', async () => {
    const savedRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Northwind Labs',
        role_title: 'Frontend Engineer',
        status: 'Saved',
        work_mode: 'Remote',
        salary_min: 120000,
        salary_max: 150000,
        job_url: 'https://northwind.example/jobs/1',
        notes: 'Bookmarking for portfolio review.',
      });

    assert.equal(savedRes.status, 201);
    assert.equal(savedRes.body.application.status, 'Saved');
    assert.equal(savedRes.body.application.applied_date, null);
    assert.equal(savedRes.body.application.user_id, userA.user.id);

    const detailSaved = await request(app)
      .get(`/api/applications/${savedRes.body.application.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(detailSaved.status, 200);
    assert.equal(detailSaved.body.history.length, 1);
    assert.equal(detailSaved.body.history[0].from_status, null);
    assert.equal(detailSaved.body.history[0].to_status, 'Saved');
    assert.equal(detailSaved.body.history[0].note, 'Application created');

    const appliedRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Contoso Cloud',
        role_title: 'Platform Engineer',
        status: 'Applied',
        work_mode: 'Hybrid',
        location: 'Seattle, WA',
      });

    assert.equal(appliedRes.status, 201);
    assert.equal(appliedRes.body.application.status, 'Applied');
    assert.match(appliedRes.body.application.applied_date, /^\d{4}-\d{2}-\d{2}$/);
  });

  it('validates create, update, query, and ID params with 400 VALIDATION_ERROR', async () => {
    const badCreate = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: '',
        role_title: 'Engineer',
        job_url: 'ftp://invalid.example/job',
        salary_min: 180000,
        salary_max: 140000,
        applied_date: '2026-02-30',
      });

    assert.equal(badCreate.status, 400);
    assert.equal(badCreate.body.error.code, 'VALIDATION_ERROR');
    const fields = badCreate.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('company'));
    assert.ok(fields.includes('job_url'));
    assert.ok(fields.includes('salary_max'));
    assert.ok(fields.includes('applied_date'));

    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Salary Co',
        role_title: 'Backend Engineer',
        salary_min: 100000,
        salary_max: 130000,
      });
    assert.equal(created.status, 201);

    // Partial update violating existing salary_max
    const badMergedSalary = await request(app)
      .patch(`/api/applications/${created.body.application.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ salary_min: 150000 });
    assert.equal(badMergedSalary.status, 400);
    assert.equal(badMergedSalary.body.error.code, 'VALIDATION_ERROR');

    const badId = await request(app)
      .get('/api/applications/not-a-number')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(badId.status, 400);
    assert.equal(badId.body.error.code, 'VALIDATION_ERROR');

    const badQuery = await request(app)
      .get('/api/applications?limit=250&status=Unknown')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(badQuery.status, 400);
    assert.equal(badQuery.body.error.code, 'VALIDATION_ERROR');
  });

  it('supports search (including LIKE wildcards), filtering, sorting, and pagination', async () => {
    const samples = [
      { company: 'Alpha 100% Corp', role_title: 'Backend Dev', status: 'Applied', work_mode: 'Remote', location: 'Remote' },
      { company: 'Beta_Systems', role_title: 'Fullstack Dev', status: 'Interviewing', work_mode: 'Hybrid', location: 'NYC' },
      { company: 'Gamma Inc', role_title: 'Staff Engineer', status: 'Offer', work_mode: 'Hybrid', location: 'Austin' },
      { company: 'Delta Labs', role_title: 'SRE', status: 'Applied', work_mode: 'Onsite', location: 'Boston' },
    ];

    for (const item of samples) {
      const res = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${userA.token}`)
        .send(item);
      assert.equal(res.status, 201);
    }

    const wildcardSearch = await request(app)
      .get('/api/applications?search=100%25')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(wildcardSearch.status, 200);
    assert.equal(wildcardSearch.body.applications.length, 1);
    assert.equal(wildcardSearch.body.applications[0].company, 'Alpha 100% Corp');

    const filtered = await request(app)
      .get('/api/applications?status=Applied&work_mode=Onsite')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.applications.length, 1);
    assert.equal(filtered.body.applications[0].company, 'Delta Labs');

    const page1 = await request(app)
      .get('/api/applications?sort_by=company&sort_order=asc&page=1&limit=2')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(page1.status, 200);
    assert.equal(page1.body.applications.length, 2);
    assert.deepEqual(page1.body.pagination, { page: 1, limit: 2, total: 4, totalPages: 2 });
    assert.equal(page1.body.applications[0].company, 'Alpha 100% Corp');
    assert.equal(page1.body.applications[1].company, 'Beta_Systems');

    const page2 = await request(app)
      .get('/api/applications?sort_by=company&sort_order=asc&page=2&limit=2')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(page2.status, 200);
    assert.equal(page2.body.applications.length, 2);
    assert.equal(page2.body.applications[0].company, 'Delta Labs');
    assert.equal(page2.body.applications[1].company, 'Gamma Inc');
  });

  it('tracks status transitions via PATCH /:id/status and PATCH /:id with clean history ordering', async () => {
    const created = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Apex AI',
        role_title: 'Systems Engineer',
        status: 'Saved',
      });
    const appId = created.body.application.id;
    assert.equal(created.body.application.applied_date, null);

    // Move Saved -> Applied (auto-sets applied_date)
    const step1 = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Applied', note: 'Submitted resume and cover letter' });
    assert.equal(step1.status, 200);
    assert.equal(step1.body.application.status, 'Applied');
    assert.match(step1.body.application.applied_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(step1.body.historyEntry.from_status, 'Saved');
    assert.equal(step1.body.historyEntry.to_status, 'Applied');

    // No-op status update returns null historyEntry
    const noOp = await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Applied', note: 'Same status' });
    assert.equal(noOp.status, 200);
    assert.equal(noOp.body.historyEntry, null);

    // Move Applied -> Interviewing via PATCH /:id with status_note
    const step2 = await request(app)
      .patch(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        status: 'Interviewing',
        status_note: 'Recruiter screen scheduled',
        notes: 'Prep system design topics',
      });
    assert.equal(step2.status, 200);
    assert.equal(step2.body.application.status, 'Interviewing');

    const historyRes = await request(app)
      .get(`/api/applications/${appId}/history`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.history.length, 3);
    // Newest first
    assert.equal(historyRes.body.history[0].to_status, 'Interviewing');
    assert.equal(historyRes.body.history[0].note, 'Recruiter screen scheduled');
    assert.equal(historyRes.body.history[1].to_status, 'Applied');
    assert.equal(historyRes.body.history[2].to_status, 'Saved');
  });

  it('enforces strict user isolation and cascades status_history on delete', async () => {
    const createdA = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Private Co',
        role_title: 'Security Engineer',
        status: 'Applied',
      });
    const appIdA = createdA.body.application.id;

    // User B cannot see User A's application in list or by ID
    const listB = await request(app)
      .get('/api/applications')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.applications.length, 0);

    for (const reqCall of [
      request(app).get(`/api/applications/${appIdA}`),
      request(app).get(`/api/applications/${appIdA}/history`),
      request(app).patch(`/api/applications/${appIdA}`).send({ notes: 'hack' }),
      request(app).patch(`/api/applications/${appIdA}/status`).send({ status: 'Offer' }),
      request(app).delete(`/api/applications/${appIdA}`),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${userB.token}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }

    // User A deletes own application and status_history cascades
    const delRes = await request(app)
      .delete(`/api/applications/${appIdA}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.id, appIdA);

    const afterDeleteGet = await request(app)
      .get(`/api/applications/${appIdA}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(afterDeleteGet.status, 404);

    const historyCount = db
      .prepare('SELECT COUNT(*) AS count FROM status_history WHERE application_id = ?')
      .get(appIdA);
    assert.equal(Number(historyCount.count), 0);
  });
});
