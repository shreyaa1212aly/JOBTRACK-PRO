import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-reminders-12345';
process.env.SMTP_HOST = '';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');
const {
  DEFAULT_TIMEZONE,
  getLocalDateInTimeZone,
  getLocalDateTimeInTimeZone,
  zonedDateTimeToUtcIso,
  addDaysToDateString,
} = await import('../src/utils/timezone.js');
const { runDueRemindersCycle } = await import('../src/services/reminderScheduler.js');
const { sendReminderEmail } = await import('../src/services/emailService.js');
const { getUpcomingInterviews } = await import('../src/services/interviewService.js');

let activeEmailTransport;

async function registerUser(app, email, name = 'Test User', timezone) {
  const payload = {
    name,
    email,
    password: 'StrongPassword123',
  };
  if (timezone !== undefined) {
    payload.timezone = timezone;
  }
  return registerAndVerifyUser(app, activeEmailTransport, payload);
}

describe('Phase 2 Migration, Timezone, Reminders, Notifications, Scheduler & Email', () => {
  let db;
  let app;

  beforeEach(() => {
    db = initDatabase(':memory:');
    activeEmailTransport = createMockEmailTransport();
    app = createApp({ db, emailTransport: activeEmailTransport });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('non-destructively migrates a seeded Phase 0+1 database to 003_timezone_reminders_notifications', () => {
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
        INSERT INTO schema_migrations (version) VALUES ('001_initial_schema'), ('002_interviews');
      `);

      const u = legacyDb
        .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
        .run('Legacy User', 'legacy.p1@example.com', '$2a$10$legacyhash');
      const legacyUserId = Number(u.lastInsertRowid);

      const a = legacyDb
        .prepare('INSERT INTO job_applications (user_id, company, role_title, status) VALUES (?, ?, ?, ?)')
        .run(legacyUserId, 'Legacy Phase1 Co', 'Backend Engineer', 'Interviewing');
      const legacyAppId = Number(a.lastInsertRowid);

      legacyDb
        .prepare(
          `INSERT INTO interviews (user_id, application_id, interview_type, status, scheduled_date, scheduled_time)
           VALUES (?, ?, 'technical', 'upcoming', '2026-12-28', '11:00')`
        )
        .run(legacyUserId, legacyAppId);

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('003_timezone_reminders_notifications'));

      const repeatRun = runMigrations(legacyDb);
      assert.equal(repeatRun.applied, false);
      assert.deepEqual(repeatRun.appliedVersions, []);

      // Existing user gets Asia/Kolkata default and existing rows remain intact
      const migratedUser = legacyDb
        .prepare('SELECT id, name, timezone FROM users WHERE id = ?')
        .get(legacyUserId);
      assert.equal(migratedUser.timezone, 'Asia/Kolkata');

      const appCount = legacyDb.prepare('SELECT COUNT(*) AS count FROM job_applications').get();
      const intCount = legacyDb.prepare('SELECT COUNT(*) AS count FROM interviews').get();
      assert.equal(Number(appCount.count), 1);
      assert.equal(Number(intCount.count), 1);
    } finally {
      if (legacyDb.isOpen) {
        legacyDb.close();
      }
    }
  });

  it('handles DST-safe timezone conversions and fixes Phase 1 UTC midnight boundary for upcoming interviews & applied_date', async () => {
    // DST checks: America/New_York EST (-05:00) vs EDT (-04:00), and Asia/Kolkata (+05:30)
    assert.equal(
      zonedDateTimeToUtcIso('2026-12-21', '09:00', 'Asia/Kolkata'),
      '2026-12-21T03:30:00.000Z'
    );
    assert.equal(
      zonedDateTimeToUtcIso('2026-01-15', '09:00', 'America/New_York'),
      '2026-01-15T14:00:00.000Z'
    );
    assert.equal(
      zonedDateTimeToUtcIso('2026-07-15', '09:00', 'America/New_York'),
      '2026-07-15T13:00:00.000Z'
    );
    assert.equal(addDaysToDateString('2026-12-29', 5), '2027-01-03');

    // Midnight boundary test: 2026-12-21T20:00:00Z is:
    // - 2026-12-22 01:30 in Asia/Kolkata
    // - 2026-12-21 15:00 in America/New_York
    const boundaryNow = new Date('2026-12-21T20:00:00.000Z');
    assert.deepEqual(getLocalDateTimeInTimeZone('Asia/Kolkata', boundaryNow), {
      date: '2026-12-22',
      time: '01:30',
    });
    assert.deepEqual(getLocalDateTimeInTimeZone('America/New_York', boundaryNow), {
      date: '2026-12-21',
      time: '15:00',
    });

    const indiaUser = await registerUser(app, 'india.tz@example.com', 'India User');
    assert.equal(indiaUser.user.timezone, DEFAULT_TIMEZONE);

    const nyUser = await registerUser(app, 'ny.tz@example.com', 'NY User', 'America/New_York');
    assert.equal(nyUser.user.timezone, 'America/New_York');

    // Bad timezone rejected with 400
    const badTz = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${indiaUser.token}`)
      .send({ timezone: 'Mars/Olympus_Mons' });
    assert.equal(badTz.status, 400);
    assert.equal(badTz.body.error.code, 'VALIDATION_ERROR');

    // Create applications and interviews on 2026-12-21 18:00 and 2026-12-22 02:00
    const appIndia = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${indiaUser.token}`)
      .send({ company: 'IST Tech', role_title: 'Engineer', status: 'Interviewing' });
    assert.equal(appIndia.status, 201);
    assert.equal(
      appIndia.body.application.applied_date,
      getLocalDateInTimeZone('Asia/Kolkata')
    );

    const appNy = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${nyUser.token}`)
      .send({ company: 'NYC Tech', role_title: 'Engineer', status: 'Interviewing' });

    await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${indiaUser.token}`)
      .send({
        application_id: appIndia.body.application.id,
        interview_type: 'phone',
        scheduled_date: '2026-12-22',
        scheduled_time: '01:00', // 30 mins BEFORE 01:30 IST at boundaryNow
      });
    await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${indiaUser.token}`)
      .send({
        application_id: appIndia.body.application.id,
        interview_type: 'technical',
        scheduled_date: '2026-12-22',
        scheduled_time: '02:00', // 30 mins AFTER 01:30 IST at boundaryNow
      });

    await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${nyUser.token}`)
      .send({
        application_id: appNy.body.application.id,
        interview_type: 'video',
        scheduled_date: '2026-12-21',
        scheduled_time: '16:00', // AFTER 15:00 EST at boundaryNow (still Dec 21 in NY, Dec 22 in IST)
      });

    const indiaUpcoming = getUpcomingInterviews(db, indiaUser.user.id, {
      limit: 5,
      nowDate: boundaryNow,
    });
    assert.equal(indiaUpcoming.interviews.length, 1);
    assert.equal(indiaUpcoming.interviews[0].scheduled_time, '02:00');

    const nyUpcoming = getUpcomingInterviews(db, nyUser.user.id, {
      limit: 5,
      nowDate: boundaryNow,
    });
    assert.equal(nyUpcoming.interviews.length, 1);
    assert.equal(nyUpcoming.interviews[0].scheduled_date, '2026-12-21');
    assert.equal(nyUpcoming.interviews[0].scheduled_time, '16:00');
  });

  it('auto-schedules, reschedules, and cancels 5-day Applied follow-up reminders', async () => {
    const user = await registerUser(app, 'followup@example.com', 'FollowUp User', 'Asia/Kolkata');

    // Creating Applied app creates a 5-day follow-up at 09:00 Asia/Kolkata
    const createRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        company: 'Northwind Labs',
        role_title: 'Backend Engineer',
        status: 'Applied',
        applied_date: '2026-12-20',
      });
    assert.equal(createRes.status, 201);
    const appId = createRes.body.application.id;

    let remRes = await request(app)
      .get(`/api/reminders?application_id=${appId}&reminder_type=follow_up&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(remRes.status, 200);
    assert.equal(remRes.body.reminders.length, 1);
    assert.equal(
      remRes.body.reminders[0].due_at,
      zonedDateTimeToUtcIso('2026-12-25', '09:00', 'Asia/Kolkata')
    );

    // Updating applied_date while Applied reschedules (cancels old, inserts new)
    await request(app)
      .patch(`/api/applications/${appId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ applied_date: '2026-12-22' });

    remRes = await request(app)
      .get(`/api/reminders?application_id=${appId}&reminder_type=follow_up&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(remRes.body.reminders.length, 1);
    assert.equal(
      remRes.body.reminders[0].due_at,
      zonedDateTimeToUtcIso('2026-12-27', '09:00', 'Asia/Kolkata')
    );

    // Transitioning away from Applied cancels pending follow-up
    await request(app)
      .patch(`/api/applications/${appId}/status`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ status: 'Interviewing', note: 'Moved forward' });

    remRes = await request(app)
      .get(`/api/reminders?application_id=${appId}&reminder_type=follow_up&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(remRes.body.reminders.length, 0);
  });

  it('auto-schedules interview & thank-you reminders, clamps near-term interviews, and cancels on missed/cancelled', async () => {
    const user = await registerUser(app, 'interviews.rem@example.com', 'Interview User', 'Asia/Kolkata');
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        company: 'Acme Cloud',
        role_title: 'Staff Engineer',
        status: 'Applied',
        applied_date: '2026-12-20',
      });
    const appId = appRes.body.application.id;

    // Scheduling upcoming interview creates interview reminder (2h prior) and cancels pending follow-up
    const futureDate = '2027-02-10';
    const intRes = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        application_id: appId,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: futureDate,
        scheduled_time: '14:00',
        interviewer_name: 'Recruiter Name',
      });
    assert.equal(intRes.status, 201);
    const interviewId = intRes.body.interview.id;

    const followUpsPending = await request(app)
      .get(`/api/reminders?application_id=${appId}&reminder_type=follow_up&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(followUpsPending.body.reminders.length, 0);

    let intReminders = await request(app)
      .get(`/api/reminders?interview_id=${interviewId}&reminder_type=interview&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(intReminders.body.reminders.length, 1);
    assert.equal(
      intReminders.body.reminders[0].due_at,
      zonedDateTimeToUtcIso(futureDate, '12:00', 'Asia/Kolkata')
    );

    // Reschedule interview -> updates pending interview reminder
    await request(app)
      .patch(`/api/interviews/${interviewId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ scheduled_time: '16:30' });

    intReminders = await request(app)
      .get(`/api/reminders?interview_id=${interviewId}&reminder_type=interview&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(intReminders.body.reminders.length, 1);
    assert.equal(
      intReminders.body.reminders[0].due_at,
      zonedDateTimeToUtcIso(futureDate, '14:30', 'Asia/Kolkata')
    );

    // Completed interview -> cancels pending interview reminder & creates thank_you reminder
    await request(app)
      .patch(`/api/interviews/${interviewId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ status: 'completed' });

    const thankYouRes = await request(app)
      .get(`/api/reminders?interview_id=${interviewId}&reminder_type=thank_you&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(thankYouRes.body.reminders.length, 1);

    // Missed/cancelled interview -> cancels pending interview & thank_you reminders
    await request(app)
      .patch(`/api/interviews/${interviewId}`)
      .set('Authorization', `Bearer ${user.token}`)
      .send({ status: 'cancelled' });

    const activeIntReminders = await request(app)
      .get(`/api/reminders?interview_id=${interviewId}&status=pending`)
      .set('Authorization', `Bearer ${user.token}`);
    assert.equal(activeIntReminders.body.reminders.length, 0);
  });

  it('prevents duplicate notifications across repeated scheduler runs and simulated server restart', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-qa-restart-'));
    const tempDbPath = path.join(tempDir, 'restart.db');
    let db1;
    let db2;

    try {
      db1 = initDatabase(tempDbPath);
      const app1 = createApp({ db: db1, emailTransport: activeEmailTransport });
      const user = await registerUser(app1, 'candidate@example.com', 'Candidate', 'Asia/Kolkata');

      const appRes = await request(app1)
        .post('/api/applications')
        .set('Authorization', `Bearer ${user.token}`)
        .send({
          company: 'Vertex Systems',
          role_title: 'Platform Engineer',
          status: 'Applied',
          applied_date: '2026-12-01',
        });
      assert.equal(appRes.status, 201);

      const sentRecipients = [];
      const mockSendEmail = async ({ to, subject, text }) => {
        sentRecipients.push(to);
        return sendReminderEmail({ to, subject, text });
      };

      const dueWindow = new Date('2026-12-06T05:00:00.000Z'); // After 2026-12-06 09:00 IST
      const cycle1 = await runDueRemindersCycle(db1, {
        now: dueWindow,
        sendEmailFn: mockSendEmail,
      });
      assert.equal(cycle1.processedCount, 1);
      assert.equal(cycle1.notificationsCreated, 1);
      assert.deepEqual(sentRecipients, ['candidate@example.com']);

      // Immediate second run in same process -> zero duplicates
      const cycle2 = await runDueRemindersCycle(db1, {
        now: dueWindow,
        sendEmailFn: mockSendEmail,
      });
      assert.equal(cycle2.processedCount, 0);
      assert.equal(cycle2.notificationsCreated, 0);
      assert.equal(sentRecipients.length, 1);

      db1.close();

      // Simulated server restart: fresh DatabaseSync handle on same SQLite file
      db2 = new DatabaseSync(tempDbPath);
      db2.exec('PRAGMA foreign_keys = ON;');
      runMigrations(db2);
      const app2 = createApp({ db: db2 });

      const cycle3 = await runDueRemindersCycle(db2, {
        now: dueWindow,
        sendEmailFn: mockSendEmail,
      });
      assert.equal(cycle3.processedCount, 0);
      assert.equal(cycle3.notificationsCreated, 0);
      assert.equal(sentRecipients.length, 1);

      const notifRes = await request(app2)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${user.token}`);
      assert.equal(notifRes.status, 200);
      assert.equal(notifRes.body.notifications.length, 1);
      assert.equal(notifRes.body.unreadCount, 1);

      const remList = await request(app2)
        .get('/api/reminders')
        .set('Authorization', `Bearer ${user.token}`);
      assert.equal(remList.body.reminders[0].status, 'triggered');
      assert.equal(remList.body.reminders[0].email_status, 'dev_logged');
    } finally {
      if (db1 && db1.isOpen) db1.close();
      if (db2 && db2.isOpen) db2.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('handles SMTP failures gracefully without dropping in-app notifications and enforces strict multi-user isolation', async () => {
    const userA = await registerUser(app, 'alice.rem@example.com', 'Alice', 'Asia/Kolkata');
    const userB = await registerUser(app, 'bob.rem@example.com', 'Bob', 'UTC');

    const appA = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Alice Co', role_title: 'Engineer', status: 'Saved' });

    // Custom reminder via local due_date + due_time
    const customRes = await request(app)
      .post('/api/reminders')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        title: 'Prepare portfolio deck',
        message: 'Send only to myself',
        due_date: '2026-12-10',
        due_time: '09:30',
        application_id: appA.body.application.id,
      });
    assert.equal(customRes.status, 201);
    const remId = customRes.body.reminder.id;

    // Simulate SMTP failure in email delivery
    const failingSendEmail = async () => {
      throw new Error('SMTP ECONNREFUSED');
    };
    const cycleRes = await runDueRemindersCycle(db, {
      now: new Date('2026-12-10T05:00:00.000Z'),
      sendEmailFn: failingSendEmail,
    });
    assert.equal(cycleRes.processedCount, 1);
    assert.equal(cycleRes.notificationsCreated, 1);

    // Reminder records email_status='failed' and email_error, while notification is delivered
    const remCheck = await request(app)
      .get('/api/reminders')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(remCheck.body.reminders[0].email_status, 'failed');
    assert.match(remCheck.body.reminders[0].email_error, /SMTP ECONNREFUSED/);

    const notifA = await request(app)
      .get('/api/notifications?unread_only=true')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(notifA.status, 200);
    assert.equal(notifA.body.notifications.length, 1);
    assert.equal(notifA.body.unreadCount, 1);
    const notifId = notifA.body.notifications[0].id;

    // User B cannot access or mutate User A's reminders, notifications, or applications
    const crossCreate = await request(app)
      .post('/api/reminders')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        title: 'Cross-user probe',
        due_date: '2026-12-28',
        application_id: appA.body.application.id,
      });
    assert.equal(crossCreate.status, 404);

    for (const reqCall of [
      request(app).patch(`/api/reminders/${remId}`).send({ status: 'completed' }),
      request(app).delete(`/api/reminders/${remId}`),
      request(app).patch(`/api/notifications/${notifId}/read`),
    ]) {
      const res = await reqCall.set('Authorization', `Bearer ${userB.token}`);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, 'NOT_FOUND');
    }

    // Mark read and read-all for User A
    const readOne = await request(app)
      .patch(`/api/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(readOne.status, 200);
    assert.equal(readOne.body.notification.is_read, true);
    assert.equal(readOne.body.unreadCount, 0);

    const unreadFiltered = await request(app)
      .get('/api/notifications?unread_only=true')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(unreadFiltered.body.notifications.length, 0);

    const readAll = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(readAll.status, 200);
    assert.equal(readAll.body.unreadCount, 0);
  });
});
