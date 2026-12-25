import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-suite-12345';

const { initDatabase } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

async function registerTestUser(app, emailTransport, email, name = 'Analytics User') {
  return registerAndVerifyUser(app, emailTransport, {
    name,
    email,
    password: 'StrongPassword123',
  });
}

describe('Analytics API (/api/analytics)', () => {
  let db;
  let emailTransport;
  let app;
  let userA;
  let userB;

  beforeEach(async () => {
    db = initDatabase(':memory:');
    emailTransport = createMockEmailTransport();
    app = createApp({ db, emailTransport });
    userA = await registerTestUser(app, emailTransport, 'alice.analytics@example.com', 'Alice');
    userB = await registerTestUser(app, emailTransport, 'bob.analytics@example.com', 'Bob');
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('requires authentication on all analytics endpoints', async () => {
    for (const endpoint of [
      '/api/analytics/summary',
      '/api/analytics/distribution',
      '/api/analytics/trends',
    ]) {
      const res = await request(app).get(endpoint);
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('returns zeroed summary, distribution, and empty activity for a brand-new user', async () => {
    const [summaryRes, distRes, trendsRes] = await Promise.all([
      request(app).get('/api/analytics/summary').set('Authorization', `Bearer ${userA.token}`),
      request(app).get('/api/analytics/distribution').set('Authorization', `Bearer ${userA.token}`),
      request(app).get('/api/analytics/trends').set('Authorization', `Bearer ${userA.token}`),
    ]);

    assert.equal(summaryRes.status, 200);
    assert.deepEqual(summaryRes.body.summary, {
      totalApplications: 0,
      savedCount: 0,
      activeCount: 0,
      appliedCount: 0,
      interviewingCount: 0,
      offerCount: 0,
      rejectedCount: 0,
      withdrawnCount: 0,
      responseRate: 0,
      interviewRate: 0,
      offerRate: 0,
    });

    assert.equal(distRes.status, 200);
    assert.equal(distRes.body.distribution.length, 6);
    assert.ok(distRes.body.distribution.every((item) => item.count === 0 && item.percentage === 0));
    assert.deepEqual(distRes.body.workModes, [
      { work_mode: 'Remote', count: 0 },
      { work_mode: 'Hybrid', count: 0 },
      { work_mode: 'Onsite', count: 0 },
    ]);

    assert.equal(trendsRes.status, 200);
    assert.equal(trendsRes.body.trends.length, 6);
    assert.ok(
      trendsRes.body.trends.every(
        (b) => b.applications === 0 && b.interviews === 0 && b.offers === 0
      )
    );
    assert.deepEqual(trendsRes.body.recentActivity, []);
  });

  it('computes accurate summary conversion rates (including status_history), distribution, trends, and isolates users', async () => {
    // 1. Saved (Remote) -> stays Saved (excluded from submittedCount denominator)
    await request(app)
      .post('/api/analytics') // sanity no-op? no, post to /api/applications
    ;
    const savedApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Saved Co', role_title: 'Role 1', status: 'Saved', work_mode: 'Remote' });
    assert.equal(savedApp.status, 201);

    // 2. Applied (Remote) -> stays Applied
    const appliedApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Applied Co', role_title: 'Role 2', status: 'Applied', work_mode: 'Remote' });
    assert.equal(appliedApp.status, 201);

    // 3. Applied -> Interviewing (Hybrid)
    const interviewApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Interview Co', role_title: 'Role 3', status: 'Applied', work_mode: 'Hybrid' });
    await request(app)
      .patch(`/api/applications/${interviewApp.body.application.id}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Interviewing', note: 'Technical round' });

    // 4. Applied -> Interviewing -> Offer (Hybrid)
    const offerApp = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Offer Co', role_title: 'Role 4', status: 'Applied', work_mode: 'Hybrid' });
    await request(app)
      .patch(`/api/applications/${offerApp.body.application.id}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Interviewing', note: 'Onsite loop' });
    await request(app)
      .patch(`/api/applications/${offerApp.body.application.id}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Offer', note: 'Offer extended' });

    // 5. Applied -> Interviewing -> Withdrawn (Onsite) — proves history-based interviewRate counts reached interviews even if later withdrawn!
    const withdrawnAfterInterview = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Withdrawn Co', role_title: 'Role 5', status: 'Applied', work_mode: 'Onsite' });
    await request(app)
      .patch(`/api/applications/${withdrawnAfterInterview.body.application.id}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Interviewing', note: 'Phone screen' });
    await request(app)
      .patch(`/api/applications/${withdrawnAfterInterview.body.application.id}/status`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'Withdrawn', note: 'Role deprioritized' });

    // User B adds a completely separate application (must not affect User A)
    await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ company: 'Bob Exclusive', role_title: 'Engineer', status: 'Offer', work_mode: 'Remote' });

    // Total User A = 5, Saved = 1 => Submitted = 4
    // Applied = 1, Interviewing = 1, Offer = 1, Rejected = 0, Withdrawn = 1, Active = 2
    // Responded = 3 (Interview Co, Offer Co, Withdrawn Co via Interviewing in history) => 3/4 = 75.0%
    // Interview/Offer reached = 3 (Interview Co, Offer Co, Withdrawn Co) => 3/4 = 75.0%
    // Offer = 1 => 1/4 = 25.0%
    const summaryA = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(summaryA.status, 200);
    assert.deepEqual(summaryA.body.summary, {
      totalApplications: 5,
      savedCount: 1,
      activeCount: 2,
      appliedCount: 1,
      interviewingCount: 1,
      offerCount: 1,
      rejectedCount: 0,
      withdrawnCount: 1,
      responseRate: 75.0,
      interviewRate: 75.0,
      offerRate: 25.0,
    });

    const distA = await request(app)
      .get('/api/analytics/distribution')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(distA.status, 200);
    const byStatus = Object.fromEntries(
      distA.body.distribution.map((d) => [d.status, d])
    );
    assert.equal(byStatus.Saved.count, 1);
    assert.equal(byStatus.Saved.percentage, 20);
    assert.equal(byStatus.Offer.count, 1);
    assert.equal(byStatus.Rejected.count, 0);
    assert.deepEqual(distA.body.workModes, [
      { work_mode: 'Remote', count: 2 },
      { work_mode: 'Hybrid', count: 2 },
      { work_mode: 'Onsite', count: 1 },
    ]);

    const trendsA = await request(app)
      .get('/api/analytics/trends?months=3')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(trendsA.status, 200);
    assert.equal(trendsA.body.trends.length, 3);
    const currentMonthPeriod = new Date().toISOString().slice(0, 7);
    const currentBucket = trendsA.body.trends.find((b) => b.period === currentMonthPeriod);
    assert.ok(currentBucket);
    assert.equal(currentBucket.applications, 5);
    assert.equal(currentBucket.interviews, 3);
    assert.equal(currentBucket.offers, 1);
    assert.ok(trendsA.body.recentActivity.length <= 10);
    assert.ok(trendsA.body.recentActivity.every((a) => a.company !== 'Bob Exclusive'));

    // User B isolation check
    const summaryB = await request(app)
      .get('/api/analytics/summary')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(summaryB.status, 200);
    assert.equal(summaryB.body.summary.totalApplications, 1);
    assert.equal(summaryB.body.summary.offerCount, 1);
    assert.equal(summaryB.body.summary.offerRate, 100);
  });

  it('validates months query parameter on /api/analytics/trends', async () => {
    const tooSmall = await request(app)
      .get('/api/analytics/trends?months=0')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(tooSmall.status, 400);
    assert.equal(tooSmall.body.error.code, 'VALIDATION_ERROR');

    const tooLarge = await request(app)
      .get('/api/analytics/trends?months=25')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(tooLarge.status, 400);
    assert.equal(tooLarge.body.error.code, 'VALIDATION_ERROR');
  });
});

