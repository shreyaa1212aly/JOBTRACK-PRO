import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-contacts-12345';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');
const { zonedDateTimeToUtcIso, getLocalDateInTimeZone, addDaysToDateString } = await import(
  '../src/utils/timezone.js'
);
const { runDueRemindersCycle } = await import('../src/services/reminderScheduler.js');
const { sendReminderEmail } = await import('../src/services/emailService.js');

let activeEmailTransport;

async function registerUser(app, email, name = 'CRM User', timezone = 'Asia/Kolkata') {
  return registerAndVerifyUser(app, activeEmailTransport, {
    name,
    email,
    password: 'StrongPassword123',
    timezone,
  });
}

async function createAppItem(app, token, overrides = {}) {
  const res = await request(app)
    .post('/api/applications')
    .set('Authorization', `Bearer ${token}`)
    .send({
      company: 'Acme Corp',
      role_title: 'Staff Engineer',
      status: 'Interviewing',
      work_mode: 'Remote',
      ...overrides,
    });
  assert.equal(res.status, 201);
  return res.body.application;
}

describe('Phase 4 Migration, Recruiter CRM, Interactions & Follow-Up Reminders (/api/contacts)', () => {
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
    userA = await registerUser(app, 'alice.crm@example.com', 'Alice CRM', 'Asia/Kolkata');
    userB = await registerUser(app, 'bob.crm@example.com', 'Bob CRM', 'America/New_York');
    appA1 = await createAppItem(app, userA.token, {
      company: 'Northwind Labs',
      role_title: 'Backend Engineer',
    });
    appA2 = await createAppItem(app, userA.token, {
      company: 'Contoso Cloud',
      role_title: 'Platform Engineer',
    });
    appB1 = await createAppItem(app, userB.token, {
      company: 'Bob Private Co',
      role_title: 'Security Engineer',
    });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('non-destructively migrates a seeded Phases 0-3 database to 005_recruiter_contacts with zero data loss', () => {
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
        INSERT INTO schema_migrations (version)
        VALUES ('001_initial_schema'), ('002_interviews'), ('003_timezone_reminders_notifications'), ('004_documents');
      `);

      const u = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy.p3@example.com', '$2a$10$hash');
      const legacyUserId = Number(u.lastInsertRowid);

      const a = legacyDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(legacyUserId, 'Legacy Phase3 Co', 'Staff Engineer', 'Applied');
      const legacyAppId = Number(a.lastInsertRowid);

      legacyDb
        .prepare(
          `INSERT INTO documents (user_id, name, document_type, is_default)
           VALUES (?, 'Legacy Resume', 'resume', 1)`
        )
        .run(legacyUserId);

      legacyDb
        .prepare(
          `INSERT INTO reminders (user_id, application_id, reminder_type, title, due_at)
           VALUES (?, ?, 'follow_up', 'Legacy Reminder', '2026-12-31T03:30:00.000Z')`
        )
        .run(legacyUserId, legacyAppId);

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('005_recruiter_contacts'));

      const repeatRun = runMigrations(legacyDb);
      assert.equal(repeatRun.applied, false);
      assert.deepEqual(repeatRun.appliedVersions, []);

      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM users').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM job_applications').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM documents').get().c), 1);
      assert.equal(Number(legacyDb.prepare('SELECT COUNT(*) AS c FROM reminders').get().c), 1);

      const remCols = legacyDb.prepare('PRAGMA table_info(reminders)').all().map((c) => c.name);
      const notifCols = legacyDb.prepare('PRAGMA table_info(notifications)').all().map((c) => c.name);
      assert.ok(remCols.includes('contact_id'));
      assert.ok(notifCols.includes('contact_id'));
    } finally {
      if (legacyDb.isOpen) {
        legacyDb.close();
      }
    }
  });

  it('requires authentication on /api/contacts, /api/contacts/upcoming, and /api/applications/:id/contacts', async () => {
    for (const reqCall of [
      request(app).get('/api/contacts'),
      request(app).get('/api/contacts/upcoming'),
      request(app).post('/api/contacts').send({ name: 'Test', company: 'Co' }),
      request(app).get('/api/contacts/1'),
      request(app).patch('/api/contacts/1').send({ status: 'cold' }),
      request(app).delete('/api/contacts/1'),
      request(app).post('/api/contacts/1/interactions').send({ interaction_type: 'call', summary: 'Hi' }),
      request(app).get('/api/applications/1/contacts'),
      request(app).post('/api/applications/1/contacts').send({ contact_id: 1 }),
      request(app).delete('/api/applications/1/contacts/1'),
    ]) {
      const res = await reqCall;
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('supports contact CRUD, filtering, /upcoming timezone ordering, and 400 validation errors', async () => {
    const todayIst = getLocalDateInTimeZone('Asia/Kolkata');
    const tomorrowIst = addDaysToDateString(todayIst, 1);
    const nextWeekIst = addDaysToDateString(todayIst, 7);
    const pastIst = addDaysToDateString(todayIst, -3);

    // Invalid payloads rejected with 400 VALIDATION_ERROR
    const badContact = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: '',
        company: 'Northwind',
        email: 'not-an-email',
        linkedin_url: 'ftp://bad.link',
        status: 'vip',
        next_follow_up_date: '2026-02-30',
      });
    assert.equal(badContact.status, 400);
    assert.equal(badContact.body.error.code, 'VALIDATION_ERROR');
    const fields = badContact.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('name'));
    assert.ok(fields.includes('email'));
    assert.ok(fields.includes('linkedin_url'));
    assert.ok(fields.includes('status'));
    assert.ok(fields.includes('next_follow_up_date'));

    // Create contacts
    const c1 = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Jordan Lee',
        company: 'Northwind 100% Labs',
        designation: 'Staff Technical Recruiter',
        email: 'jordan.lee@northwind.example',
        phone: '+1-555-0101',
        linkedin_url: 'https://linkedin.com/in/jordan-lee',
        status: 'waiting_reply',
        next_follow_up_date: nextWeekIst,
        notes: 'Met at backend hiring event.',
        application_ids: [appA1.id],
      });
    assert.equal(c1.status, 201);
    assert.equal(c1.body.contact.linkedApplicationsCount, 1);

    const c2 = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Priya Sharma',
        company: 'Contoso Cloud',
        designation: 'Engineering Manager',
        status: 'in_touch',
        next_follow_up_date: tomorrowIst,
      });
    assert.equal(c2.status, 201);

    const c3Past = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Cold Recruiter',
        company: 'Old Co',
        status: 'cold',
        next_follow_up_date: pastIst,
      });
    assert.equal(c3Past.status, 201);

    const c4Archived = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Archived Contact',
        company: 'Archive Co',
        status: 'archived',
        next_follow_up_date: tomorrowIst,
      });
    assert.equal(c4Archived.status, 201);

    // Search with % wildcard & company filter & status filter
    const searchWildcard = await request(app)
      .get('/api/contacts?search=100%25&status=waiting_reply')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(searchWildcard.status, 200);
    assert.equal(searchWildcard.body.contacts.length, 1);
    assert.equal(searchWildcard.body.contacts[0].name, 'Jordan Lee');

    const upcomingFilter = await request(app)
      .get('/api/contacts?upcoming_follow_up=true')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(upcomingFilter.status, 200);
    assert.equal(upcomingFilter.body.contacts.length, 2); // c2 (tomorrow) and c1 (nextWeek), excluding past & archived
    assert.equal(upcomingFilter.body.contacts[0].name, 'Priya Sharma');
    assert.equal(upcomingFilter.body.contacts[1].name, 'Jordan Lee');

    const upcomingEndpoint = await request(app)
      .get('/api/contacts/upcoming?limit=1')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(upcomingEndpoint.status, 200);
    assert.equal(upcomingEndpoint.body.contacts.length, 1);
    assert.equal(upcomingEndpoint.body.contacts[0].name, 'Priya Sharma');

    // PATCH update
    const patched = await request(app)
      .patch(`/api/contacts/${c1.body.contact.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'in_touch', designation: 'Lead Technical Recruiter' });
    assert.equal(patched.status, 200);
    assert.equal(patched.body.contact.status, 'in_touch');
    assert.equal(patched.body.contact.designation, 'Lead Technical Recruiter');
  });

  it('logs and deletes interactions, updates last_contacted_at, and links contacts to applications', async () => {
    const cRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Morgan Cho',
        company: 'Northwind Labs',
        email: 'morgan@northwind.example',
        status: 'active',
      });
    const contactId = cRes.body.contact.id;

    // Log two interactions
    const int1 = await request(app)
      .post(`/api/contacts/${contactId}/interactions`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        interaction_type: 'email',
        summary: 'Sent intro and resume',
        interaction_date: '2026-12-10',
        application_id: appA1.id,
        notes: 'Mentioned distributed systems experience.',
      });
    assert.equal(int1.status, 201);
    assert.equal(int1.body.contact.last_contacted_at, '2026-12-10');
    assert.equal(int1.body.contact.interactionsCount, 1);

    const int2 = await request(app)
      .post(`/api/contacts/${contactId}/interactions`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        interaction_type: 'call',
        summary: '15-min phone sync',
        interaction_date: '2026-12-18',
      });
    assert.equal(int2.status, 201);
    assert.equal(int2.body.contact.last_contacted_at, '2026-12-18');
    assert.equal(int2.body.contact.interactionsCount, 2);

    // Delete older interaction
    const delInt = await request(app)
      .delete(`/api/contacts/${contactId}/interactions/${int1.body.interaction.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delInt.status, 200);

    // Application-contact linking via POST /api/applications, PATCH /api/applications/:id, and /:id/contacts
    const appWithContact = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Vertex AI',
        role_title: 'ML Platform Engineer',
        status: 'Applied',
        contact_ids: [contactId],
      });
    assert.equal(appWithContact.status, 201);
    const vertexAppId = appWithContact.body.application.id;

    let appDetail = await request(app)
      .get(`/api/applications/${vertexAppId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(appDetail.status, 200);
    assert.equal(appDetail.body.contacts.length, 1);
    assert.equal(appDetail.body.contacts[0].id, contactId);

    // Attach to appA2 via POST /api/applications/:id/contacts
    const attachRes = await request(app)
      .post(`/api/applications/${appA2.id}/contacts`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ contact_id: contactId });
    assert.equal(attachRes.status, 201);
    assert.equal(attachRes.body.contacts.length, 1);

    // Detach from appA2
    const detachRes = await request(app)
      .delete(`/api/applications/${appA2.id}/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(detachRes.status, 200);
    assert.equal(detachRes.body.contacts.length, 0);

    // Sync via PATCH /api/applications/:id contact_ids: []
    const patchClear = await request(app)
      .patch(`/api/applications/${vertexAppId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ contact_ids: [] });
    assert.equal(patchClear.status, 200);

    const listContactsAfter = await request(app)
      .get(`/api/applications/${vertexAppId}/contacts`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(listContactsAfter.body.contacts.length, 0);
  });

  it('syncs contact follow-up reminders, triggers candidate-only duplicate-safe notifications, and preserves linked applications on delete', async () => {
    const cRes = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Recruiter External',
        company: 'Northwind Labs',
        email: 'recruiter.external@northwind.example',
        status: 'waiting_reply',
        next_follow_up_date: '2026-12-26',
        application_ids: [appA1.id],
      });
    assert.equal(cRes.status, 201);
    const contactId = cRes.body.contact.id;

    // 1. Follow-up reminder created at 09:00 Asia/Kolkata
    let remList = await request(app)
      .get('/api/reminders?reminder_type=follow_up&status=pending')
      .set('Authorization', `Bearer ${userA.token}`);
    const contactRem1 = remList.body.reminders.find((r) => r.contact_id === contactId);
    assert.ok(contactRem1);
    assert.equal(
      contactRem1.due_at,
      zonedDateTimeToUtcIso('2026-12-26', '09:00', 'Asia/Kolkata')
    );

    // 2. Reschedule next_follow_up_date -> old cancelled, new pending created
    await request(app)
      .patch(`/api/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ next_follow_up_date: '2026-12-28' });

    remList = await request(app)
      .get('/api/reminders?reminder_type=follow_up&status=pending')
      .set('Authorization', `Bearer ${userA.token}`);
    const pendingForContact = remList.body.reminders.filter((r) => r.contact_id === contactId);
    assert.equal(pendingForContact.length, 1);
    assert.equal(
      pendingForContact[0].due_at,
      zonedDateTimeToUtcIso('2026-12-28', '09:00', 'Asia/Kolkata')
    );

    // 3. Trigger due reminder -> candidate-only email (userA.user.email, NEVER contact.email) & no duplicate notifications on repeat run
    const sentTo = [];
    const mockSend = async ({ to, subject, text }) => {
      sentTo.push(to);
      return sendReminderEmail({ to, subject, text });
    };

    const dueTime = new Date('2026-12-28T05:00:00.000Z'); // 10:30 IST
    const cycle1 = await runDueRemindersCycle(db, { now: dueTime, sendEmailFn: mockSend });
    assert.equal(cycle1.processedCount, 1);
    assert.equal(cycle1.notificationsCreated, 1);
    assert.deepEqual(sentTo, ['alice.crm@example.com']);
    assert.ok(!sentTo.includes('recruiter.external@northwind.example'));

    const cycle2 = await runDueRemindersCycle(db, { now: dueTime, sendEmailFn: mockSend });
    assert.equal(cycle2.processedCount, 0);
    assert.equal(cycle2.notificationsCreated, 0);
    assert.equal(sentTo.length, 1);

    // 4. Schedule another follow-up and archive -> cancels pending reminder
    await request(app)
      .patch(`/api/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ next_follow_up_date: '2027-01-05' });
    await request(app)
      .patch(`/api/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ status: 'archived' });

    remList = await request(app)
      .get('/api/reminders?reminder_type=follow_up&status=pending')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(remList.body.reminders.filter((r) => r.contact_id === contactId).length, 0);

    // 5. Delete contact -> removes contact, reminders, and links while leaving appA1 completely intact
    const delContact = await request(app)
      .delete(`/api/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delContact.status, 200);

    const appAfterDelete = await request(app)
      .get(`/api/applications/${appA1.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(appAfterDelete.status, 200);
    assert.equal(appAfterDelete.body.application.company, 'Northwind Labs');
    assert.deepEqual(appAfterDelete.body.contacts, []);
  });

  it('enforces strict multi-user 404 isolation across /api/contacts and /api/applications/:id/contacts', async () => {
    const cResA = await request(app)
      .post('/api/contacts')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        name: 'Alice Contact',
        company: 'Northwind Labs',
      });
    const contactAId = cResA.body.contact.id;

    const intResA = await request(app)
      .post(`/api/contacts/${contactAId}/interactions`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ interaction_type: 'call', summary: 'Private call' });
    const interactionAId = intResA.body.interaction.id;

    const listB = await request(app)
      .get('/api/contacts')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.contacts.length, 0);

    for (const reqCall of [
      request(app).get(`/api/contacts/${contactAId}`),
      request(app).patch(`/api/contacts/${contactAId}`).send({ status: 'cold' }),
      request(app).delete(`/api/contacts/${contactAId}`),
      request(app).post(`/api/contacts/${contactAId}/interactions`).send({
        interaction_type: 'email',
        summary: 'Hijack',
      }),
      request(app).delete(`/api/contacts/${contactAId}/interactions/${interactionAId}`),
      request(app).post('/api/contacts').send({
        name: 'Hijack App Link',
        company: 'Co',
        application_ids: [appA1.id],
      }),
      request(app).get(`/api/applications/${appA1.id}/contacts`),
      request(app).post(`/api/applications/${appA1.id}/contacts`).send({ contact_id: contactAId }),
      request(app).post(`/api/applications/${appB1.id}/contacts`).send({ contact_id: contactAId }),
      request(app).delete(`/api/applications/${appA1.id}/contacts/${contactAId}`),
      request(app).post('/api/applications').send({
        company: 'Sneaky',
        role_title: 'Engineer',
        contact_ids: [contactAId],
      }),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${userB.token}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }
  });
});
