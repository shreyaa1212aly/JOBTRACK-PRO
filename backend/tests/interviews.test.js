import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-interviews-12345';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

let activeEmailTransport;

async function registerUser(app, email, name = 'Test User') {
  return registerAndVerifyUser(app, activeEmailTransport, {
    name,
    email,
    password: 'StrongPassword123',
  });
}

async function createApplication(app, token, overrides = {}) {
  const res = await request(app)
    .post('/api/applications')
    .set('Authorization', `Bearer ${token}`)
    .send({
      company: 'Acme Corp',
      role_title: 'Software Engineer',
      status: 'Interviewing',
      work_mode: 'Remote',
      ...overrides,
    });
  assert.equal(res.status, 201);
  return res.body.application;
}

describe('Phase 1 Migration & Interviews API (/api/interviews)', () => {
  let db;
  let app;
  let userA;
  let userB;
  let appA1;
  let appA2;
  let appB1;

  beforeEach(async () => {
    db = initDatabase(':memory:');
    activeEmailTransport = createMockEmailTransport();
    app = createApp({ db, emailTransport: activeEmailTransport });
    userA = await registerUser(app, 'alice.interviews@example.com', 'Alice');
    userB = await registerUser(app, 'bob.interviews@example.com', 'Bob');
    appA1 = await createApplication(app, userA.token, {
      company: 'Northwind Labs',
      role_title: 'Backend Engineer',
      status: 'Interviewing',
    });
    appA2 = await createApplication(app, userA.token, {
      company: 'Contoso 100% Cloud',
      role_title: 'Staff Engineer',
      status: 'Applied',
    });
    appB1 = await createApplication(app, userB.token, {
      company: 'Bob Private Co',
      role_title: 'Platform Engineer',
      status: 'Interviewing',
    });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('non-destructively migrates a seeded Phase 0 database to 002_interviews with zero data loss', async () => {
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
          updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
          CHECK (salary_min IS NULL OR salary_max IS NULL OR salary_max >= salary_min)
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
        INSERT INTO schema_migrations (version) VALUES ('001_initial_schema');
      `);

      const u = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy@example.com', '$2a$10$legacyhash');
      const legacyUserId = Number(u.lastInsertRowid);

      const a = legacyDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(legacyUserId, 'Legacy Corp', 'Principal Engineer', 'Interviewing');
      const legacyAppId = Number(a.lastInsertRowid);

      legacyDb
        .prepare('INSERT INTO status_history (application_id, user_id, from_status, to_status, note) VALUES (?, ?, NULL, ?, ?)')
        .run(legacyAppId, legacyUserId, 'Interviewing', 'Legacy note');

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('002_interviews'));

      const secondRun = runMigrations(legacyDb);
      assert.equal(secondRun.applied, false);
      assert.deepEqual(secondRun.appliedVersions, []);

      // Verify Phase 0 rows preserved intact
      const usersCount = legacyDb.prepare('SELECT COUNT(*) AS count FROM users').get();
      const appsCount = legacyDb.prepare('SELECT COUNT(*) AS count FROM job_applications').get();
      const historyCount = legacyDb.prepare('SELECT COUNT(*) AS count FROM status_history').get();
      assert.equal(Number(usersCount.count), 1);
      assert.equal(Number(appsCount.count), 1);
      assert.equal(Number(historyCount.count), 1);

      // Verify interviews table and all 3 indexes exist
      const indexRows = legacyDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_interviews_%' ORDER BY name")
        .all()
        .map((r) => r.name);
      assert.deepEqual(indexRows, [
        'idx_interviews_application_id',
        'idx_interviews_user_date',
        'idx_interviews_user_status',
      ]);

      // Verify an interview can be inserted for the preserved legacy application
      const inserted = legacyDb
        .prepare(
          `INSERT INTO interviews (user_id, application_id, interview_type, scheduled_date, scheduled_time)
           VALUES (?, ?, 'technical', '2026-12-30', '14:00')`
        )
        .run(legacyUserId, legacyAppId);
      assert.equal(Number(inserted.changes), 1);
    } finally {
      if (legacyDb.isOpen) {
        legacyDb.close();
      }
    }
  });

  it('requires authentication on /api/interviews and /api/interviews/upcoming', async () => {
    for (const reqCall of [
      request(app).get('/api/interviews'),
      request(app).get('/api/interviews/upcoming'),
      request(app).post('/api/interviews').send({}),
      request(app).get('/api/interviews/1'),
      request(app).patch('/api/interviews/1').send({ status: 'completed' }),
      request(app).delete('/api/interviews/1'),
    ]) {
      const res = await reqCall;
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('schedules interviews across all 6 types and 4 statuses with prep_checklist, questions, and feedback', async () => {
    const types = ['phone', 'video', 'technical', 'behavioral', 'hr', 'final'];
    const statuses = ['upcoming', 'completed', 'missed', 'cancelled'];

    for (let idx = 0; idx < types.length; idx += 1) {
      const type = types[idx];
      const status = statuses[idx % statuses.length];
      const res = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({
          application_id: appA1.id,
          interview_type: type,
          status,
          scheduled_date: `2026-12-${String(22 + idx).padStart(2, '0')}`,
          scheduled_time: `1${idx}:30`,
          duration_minutes: 45 + idx * 5,
          location_or_link: 'https://meet.example.com/interview-room',
          interviewer_name: `Interviewer ${idx + 1}`,
          prep_checklist: [
            { id: `p-${idx}-1`, label: 'Review architecture notes', done: idx % 2 === 0 },
          ],
          questions: `Question for ${type}`,
          feedback: status === 'completed' ? 'Strong signal' : '',
          notes: `Notes for ${type}`,
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.interview.interview_type, type);
      assert.equal(res.body.interview.status, status);
      assert.equal(res.body.interview.company, 'Northwind Labs');
      assert.equal(res.body.interview.role_title, 'Backend Engineer');
      assert.equal(res.body.interview.application_status, 'Interviewing');
      assert.ok(Array.isArray(res.body.interview.prep_checklist));
      assert.equal(res.body.interview.prep_checklist.length, 1);
      assert.equal(res.body.interview.questions, `Question for ${type}`);
    }
  });

  it('validates create, update, query, and ID params with 400 VALIDATION_ERROR', async () => {
    const badCreate = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appA1.id,
        interview_type: 'panel',
        status: 'rescheduled',
        scheduled_date: '2026-02-30',
        scheduled_time: '25:99',
        duration_minutes: 2,
        prep_checklist: [{ id: '', label: '', done: 'yes' }],
      });

    assert.equal(badCreate.status, 400);
    assert.equal(badCreate.body.error.code, 'VALIDATION_ERROR');
    const fields = badCreate.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('interview_type'));
    assert.ok(fields.includes('status'));
    assert.ok(fields.includes('scheduled_date'));
    assert.ok(fields.includes('scheduled_time'));
    assert.ok(fields.includes('duration_minutes'));

    const created = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appA1.id,
        interview_type: 'technical',
        scheduled_date: '2026-12-28',
        scheduled_time: '14:00',
      });
    assert.equal(created.status, 201);

    const emptyPatch = await request(app)
      .patch(`/api/interviews/${created.body.interview.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    assert.equal(emptyPatch.status, 400);
    assert.equal(emptyPatch.body.error.code, 'VALIDATION_ERROR');

    const badId = await request(app)
      .get('/api/interviews/not-an-id')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(badId.status, 400);
    assert.equal(badId.body.error.code, 'VALIDATION_ERROR');

    const badUpcomingLimit = await request(app)
      .get('/api/interviews/upcoming?limit=99')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(badUpcomingLimit.status, 400);
    assert.equal(badUpcomingLimit.body.error.code, 'VALIDATION_ERROR');
  });

  it('enforces strict user isolation and 404 NOT_FOUND for unowned or missing applications/interviews', async () => {
    // User A cannot schedule interview for User B's application or non-existent application
    const unownedAppCreate = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appB1.id,
        interview_type: 'phone',
        scheduled_date: '2026-12-29',
        scheduled_time: '09:00',
      });
    assert.equal(unownedAppCreate.status, 404);
    assert.equal(unownedAppCreate.body.error.code, 'NOT_FOUND');

    const missingAppCreate = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: 999999,
        interview_type: 'phone',
        scheduled_date: '2026-12-29',
        scheduled_time: '09:00',
      });
    assert.equal(missingAppCreate.status, 404);
    assert.equal(missingAppCreate.body.error.code, 'NOT_FOUND');

    // User A creates an interview on appA1
    const createdA = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appA1.id,
        interview_type: 'video',
        scheduled_date: '2026-12-29',
        scheduled_time: '11:00',
      });
    assert.equal(createdA.status, 201);
    const interviewIdA = createdA.body.interview.id;

    // Cannot reassign interview to User B's application
    const badReassign = await request(app)
      .patch(`/api/interviews/${interviewIdA}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ application_id: appB1.id });
    assert.equal(badReassign.status, 404);
    assert.equal(badReassign.body.error.code, 'NOT_FOUND');

    // User B sees empty lists and gets 404 on User A's interview ID
    const listB = await request(app)
      .get('/api/interviews')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.interviews.length, 0);

    for (const reqCall of [
      request(app).get(`/api/interviews/${interviewIdA}`),
      request(app).patch(`/api/interviews/${interviewIdA}`).send({ status: 'completed' }),
      request(app).delete(`/api/interviews/${interviewIdA}`),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${userB.token}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }
  });

  it('supports GET /api/interviews filters and GET /api/interviews/upcoming ordering & limit', async () => {
    const today = new Date();
    const fmt = (offsetDays) => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + offsetDays));
      return d.toISOString().slice(0, 10);
    };

    const pastDate = fmt(-3);
    const tomorrow = fmt(1);
    const nextWeek = fmt(7);
    const nextMonth = fmt(25);

    const payloads = [
      {
        application_id: appA1.id,
        interview_type: 'phone',
        status: 'completed',
        scheduled_date: pastDate,
        scheduled_time: '09:00',
        interviewer_name: 'Pat Quinn',
      },
      {
        application_id: appA2.id,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: nextWeek,
        scheduled_time: '15:00',
        interviewer_name: 'Samira Patel',
        notes: 'Prepare 100% coverage plan',
      },
      {
        application_id: appA1.id,
        interview_type: 'hr',
        status: 'upcoming',
        scheduled_date: tomorrow,
        scheduled_time: '10:30',
        interviewer_name: 'Taylor Brooks',
      },
      {
        application_id: appA2.id,
        interview_type: 'final',
        status: 'upcoming',
        scheduled_date: nextMonth,
        scheduled_time: '13:00',
        interviewer_name: 'Morgan Reyes',
      },
      {
        application_id: appA1.id,
        interview_type: 'behavioral',
        status: 'cancelled',
        scheduled_date: tomorrow,
        scheduled_time: '16:00',
        interviewer_name: 'Cancelled Host',
      },
    ];

    for (const body of payloads) {
      const res = await request(app)
        .post('/api/interviews')
        .set('Authorization', `Bearer ${userA.token}`)
        .send(body);
      assert.equal(res.status, 201);
    }

    // /upcoming: only status='upcoming' and scheduled_date >= today, ordered soonest first
    const upcomingRes = await request(app)
      .get('/api/interviews/upcoming?limit=2')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(upcomingRes.status, 200);
    assert.equal(upcomingRes.body.interviews.length, 2);
    assert.equal(upcomingRes.body.interviews[0].scheduled_date, tomorrow);
    assert.equal(upcomingRes.body.interviews[0].interview_type, 'hr');
    assert.equal(upcomingRes.body.interviews[1].scheduled_date, nextWeek);
    assert.equal(upcomingRes.body.interviews[1].interview_type, 'technical');

    // Filter by status & interview_type
    const byStatusAndType = await request(app)
      .get('/api/interviews?status=upcoming&interview_type=technical')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(byStatusAndType.status, 200);
    assert.equal(byStatusAndType.body.interviews.length, 1);
    assert.equal(byStatusAndType.body.interviews[0].interviewer_name, 'Samira Patel');

    // Filter by application_id
    const byApp = await request(app)
      .get(`/api/interviews?application_id=${appA2.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(byApp.status, 200);
    assert.equal(byApp.body.interviews.length, 2);
    assert.ok(byApp.body.interviews.every((i) => i.application_id === appA2.id));

    // Filter by date range
    const byDateRange = await request(app)
      .get(`/api/interviews?from_date=${tomorrow}&to_date=${nextWeek}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(byDateRange.status, 200);
    assert.equal(byDateRange.body.interviews.length, 3);

    // Search with % LIKE wildcard escaped
    const byWildcardSearch = await request(app)
      .get('/api/interviews?search=100%25')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(byWildcardSearch.status, 200);
    assert.equal(byWildcardSearch.body.interviews.length, 2);
    assert.ok(byWildcardSearch.body.interviews.every((i) => i.company === 'Contoso 100% Cloud'));
  });

  it('updates prep checklist, questions, feedback, and status via PATCH, and cascades delete with parent application', async () => {
    const created = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appA1.id,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: '2026-12-29',
        scheduled_time: '14:00',
        prep_checklist: [
          { id: 'c1', label: 'Review SQLite WAL', done: false },
          { id: 'c2', label: 'Prepare STAR stories', done: false },
        ],
      });
    assert.equal(created.status, 201);
    const id = created.body.interview.id;

    // Toggle checklist item & add questions/feedback/completed status
    const patched = await request(app)
      .patch(`/api/interviews/${id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        status: 'completed',
        prep_checklist: [
          { id: 'c1', label: 'Review SQLite WAL', done: true },
          { id: 'c2', label: 'Prepare STAR stories', done: false },
        ],
        questions: 'How does the team handle schema migrations?',
        feedback: 'Strong architecture discussion; advancing to final.',
      });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.interview.status, 'completed');
    assert.equal(patched.body.interview.prep_checklist[0].done, true);
    assert.equal(patched.body.interview.prep_checklist[1].done, false);
    assert.equal(patched.body.interview.questions, 'How does the team handle schema migrations?');
    assert.equal(
      patched.body.interview.feedback,
      'Strong architecture discussion; advancing to final.'
    );

    // Explicit delete
    const delRes = await request(app)
      .delete(`/api/interviews/${id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.id, id);

    const getAfterDel = await request(app)
      .get(`/api/interviews/${id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(getAfterDel.status, 404);

    // Create another interview and verify ON DELETE CASCADE when parent application is deleted
    const cascadeCandidate = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        application_id: appA1.id,
        interview_type: 'final',
        scheduled_date: '2026-12-31',
        scheduled_time: '16:00',
      });
    assert.equal(cascadeCandidate.status, 201);
    const cascadeId = cascadeCandidate.body.interview.id;

    const delApp = await request(app)
      .delete(`/api/applications/${appA1.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delApp.status, 200);

    const afterCascadeGet = await request(app)
      .get(`/api/interviews/${cascadeId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(afterCascadeGet.status, 404);
  });
});
