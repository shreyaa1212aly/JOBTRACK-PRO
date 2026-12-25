import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { closeDb } from './connection.js';
import { initDatabase } from './migrate.js';
import { provisionAdminUser } from './provisionAdmin.js';
import { addDaysToDateString, getLocalDateInTimeZone } from '../utils/timezone.js';
import { syncApplicationFollowUpReminder, syncContactFollowUpReminder, syncInterviewReminders } from '../services/reminderService.js';

const DEMO_CANDIDATE_EMAIL = 'demo.candidate@jobtrack.local';
const DEMO_CANDIDATE_PASSWORD = process.env.DEMO_CANDIDATE_PASSWORD || 'DemoTrack#2026';
const DEMO_ADMIN_EMAIL = 'demo.admin@jobtrack.local';
const DEMO_ADMIN_PASSWORD = process.env.DEMO_ADMIN_PASSWORD || 'AdminTrack#2026';

/**
 * Non-destructively seeds clearly labeled sample presentation accounts and
 * realistic sample records only if the demo candidate account does not yet exist.
 * Never deletes or overwrites existing user records.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} [uploadDir]
 */
export async function seedDemoData(db, uploadDir = env.uploadDir) {
  const existingCandidate = db
    .prepare('SELECT id, email FROM users WHERE email = ?')
    .get(DEMO_CANDIDATE_EMAIL);

  const existingAdmin = db
    .prepare('SELECT id, email FROM users WHERE email = ?')
    .get(DEMO_ADMIN_EMAIL);

  if (!existingAdmin) {
    await provisionAdminUser(db, {
      email: DEMO_ADMIN_EMAIL,
      password: DEMO_ADMIN_PASSWORD,
      name: 'Demo Administrator',
    });
  }

  if (existingCandidate) {
    return { seeded: false, candidateEmail: DEMO_CANDIDATE_EMAIL, adminEmail: DEMO_ADMIN_EMAIL };
  }

  const tz = 'Asia/Kolkata';
  const today = getLocalDateInTimeZone(tz);
  const hash = await bcrypt.hash(DEMO_CANDIDATE_PASSWORD, 10);

  const userRes = db
    .prepare(
      `INSERT INTO users (
         name, email, password_hash, target_role, location, timezone,
         role, account_status, email_verified, email_verified_at
       )
       VALUES (?, ?, ?, ?, ?, ?, 'candidate', 'active', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`
    )
    .run('Aarav Mehta (Demo)', DEMO_CANDIDATE_EMAIL, hash, 'Full-Stack Developer', 'Bengaluru, IN', tz);

  const userId = Number(userRes.lastInsertRowid);

  // Sample documents (real PDF & TXT files in uploadDir)
  fs.mkdirSync(uploadDir, { recursive: true });
  const resumeStored = `${crypto.randomUUID()}.pdf`;
  const coverStored = `${crypto.randomUUID()}.txt`;
  const resumeBytes = Buffer.from('%PDF-1.4\n% Job Track Pro Sample Resume\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n', 'utf8');
  const coverBytes = Buffer.from('Sample tailored cover letter for Full-Stack Developer applications.\n', 'utf8');
  fs.writeFileSync(path.join(uploadDir, resumeStored), resumeBytes);
  fs.writeFileSync(path.join(uploadDir, coverStored), coverBytes);

  const resumeDocRes = db
    .prepare(`INSERT INTO documents (user_id, name, document_type, is_default, current_version) VALUES (?, ?, 'resume', 1, 1)`)
    .run(userId, 'Full-Stack SWE Resume');
  const resumeDocId = Number(resumeDocRes.lastInsertRowid);
  db.prepare(
    `INSERT INTO document_versions (document_id, user_id, version_number, original_filename, stored_filename, mime_type, file_size, version_note)
     VALUES (?, ?, 1, 'Aarav_Mehta_Resume.pdf', ?, 'application/pdf', ?, 'Presentation baseline resume')`
  ).run(resumeDocId, userId, resumeStored, resumeBytes.length);

  const coverDocRes = db
    .prepare(`INSERT INTO documents (user_id, name, document_type, is_default, current_version) VALUES (?, ?, 'cover_letter', 0, 1)`)
    .run(userId, 'Product Engineering Cover Letter');
  const coverDocId = Number(coverDocRes.lastInsertRowid);
  db.prepare(
    `INSERT INTO document_versions (document_id, user_id, version_number, original_filename, stored_filename, mime_type, file_size, version_note)
     VALUES (?, ?, 1, 'Cover_Letter_General.txt', ?, 'text/plain', ?, 'Sample cover letter')`
  ).run(coverDocId, userId, coverStored, coverBytes.length);

  // Sample job applications across multiple stages
  const sampleApps = [
    {
      company: 'Northwind Cloud',
      role_title: 'Full-Stack Software Engineer',
      status: 'Interviewing',
      applied_date: addDaysToDateString(today, -7),
      work_mode: 'Hybrid',
      location: 'Bengaluru, IN',
      salary_min: 1400000,
      salary_max: 1900000,
      source: 'LinkedIn',
      job_url: 'https://northwind.example.com/careers/fullstack',
      notes: 'Completed initial screen; technical round scheduled.',
      history: ['Saved', 'Applied', 'Interviewing'],
    },
    {
      company: 'Acme FinTech',
      role_title: 'Backend Node.js Developer',
      status: 'Applied',
      applied_date: addDaysToDateString(today, -2),
      work_mode: 'Remote',
      location: 'Remote (India)',
      salary_min: 1200000,
      salary_max: 1600000,
      source: 'Company Portal',
      job_url: 'https://acmefintech.example.com/jobs/backend',
      notes: 'Submitted with default resume and tailored cover letter.',
      history: ['Applied'],
    },
    {
      company: 'Summit Analytics',
      role_title: 'Software Engineer — Data Platform',
      status: 'Offer',
      applied_date: addDaysToDateString(today, -18),
      work_mode: 'Onsite',
      location: 'Hyderabad, IN',
      salary_min: 1600000,
      salary_max: 2100000,
      source: 'Referral',
      job_url: 'https://summit.example.com/jobs/data-swe',
      notes: 'Received verbal offer; reviewing compensation package.',
      history: ['Applied', 'Interviewing', 'Offer'],
    },
    {
      company: 'Vertex Systems',
      role_title: 'Frontend React Engineer',
      status: 'Saved',
      applied_date: null,
      work_mode: 'Remote',
      location: 'Remote',
      salary_min: 1100000,
      salary_max: 1500000,
      source: 'Wellfound',
      job_url: 'https://vertex.example.com/careers/react',
      notes: 'Bookmarked to apply after portfolio update.',
      history: ['Saved'],
    },
    {
      company: 'Orion Logistics',
      role_title: 'Associate Product Engineer',
      status: 'Rejected',
      applied_date: addDaysToDateString(today, -25),
      work_mode: 'Hybrid',
      location: 'Pune, IN',
      salary_min: 900000,
      salary_max: 1200000,
      source: 'Naukri',
      job_url: 'https://orion.example.com/jobs/ape',
      notes: 'Completed OA; received feedback to strengthen system design.',
      history: ['Applied', 'Rejected'],
    },
  ];

  const createdApps = [];
  for (const appData of sampleApps) {
    const appRes = db
      .prepare(
        `INSERT INTO job_applications (
          user_id, company, role_title, status, applied_date,
          job_url, location, work_mode, salary_min, salary_max, source, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        appData.company,
        appData.role_title,
        appData.status,
        appData.applied_date,
        appData.job_url,
        appData.location,
        appData.work_mode,
        appData.salary_min,
        appData.salary_max,
        appData.source,
        appData.notes
      );
    const appId = Number(appRes.lastInsertRowid);
    createdApps.push({ id: appId, ...appData });

    let prev = null;
    for (const stage of appData.history) {
      db.prepare(
        `INSERT INTO status_history (application_id, user_id, from_status, to_status, note)
         VALUES (?, ?, ?, ?, ?)`
      ).run(appId, userId, prev, stage, prev === null ? 'Application created' : `Moved to ${stage}`);
      prev = stage;
    }

    syncApplicationFollowUpReminder(db, {
      userId,
      application: { id: appId, ...appData },
      userTimezone: tz,
    });
  }

  // Link documents to top applications
  db.prepare(
    `INSERT INTO application_documents (user_id, application_id, document_id, linked_version) VALUES (?, ?, ?, 1)`
  ).run(userId, createdApps[0].id, resumeDocId);
  db.prepare(
    `INSERT INTO application_documents (user_id, application_id, document_id, linked_version) VALUES (?, ?, ?, 1)`
  ).run(userId, createdApps[1].id, resumeDocId);
  db.prepare(
    `INSERT INTO application_documents (user_id, application_id, document_id, linked_version) VALUES (?, ?, ?, 1)`
  ).run(userId, createdApps[1].id, coverDocId);

  // Sample upcoming & completed interviews
  const upcomingDate = addDaysToDateString(today, 2);
  const completedDate = addDaysToDateString(today, -3);

  const upIntRes = db
    .prepare(
      `INSERT INTO interviews (
        user_id, application_id, interview_type, status, scheduled_date, scheduled_time,
        duration_minutes, location_or_link, interviewer_name, prep_checklist, questions, notes
      ) VALUES (?, ?, 'technical', 'upcoming', ?, '15:00', 60, ?, 'Rohan Kulkarni', ?, ?, ?)`
    )
    .run(
      userId,
      createdApps[0].id,
      upcomingDate,
      'https://meet.example.com/northwind-tech',
      JSON.stringify([
        { id: 'chk-1', label: 'Review REST API design patterns', done: true },
        { id: 'chk-2', label: 'Practice SQLite indexing & query tuning', done: false },
      ]),
      'Ask about team engineering roadmap and mentorship.',
      'Focus on Node.js backend architecture and React state management.'
    );
  syncInterviewReminders(db, {
    userId,
    interview: {
      id: Number(upIntRes.lastInsertRowid),
      application_id: createdApps[0].id,
      interview_type: 'technical',
      status: 'upcoming',
      scheduled_date: upcomingDate,
      scheduled_time: '15:00',
      location_or_link: 'https://meet.example.com/northwind-tech',
    },
    application: createdApps[0],
    userTimezone: tz,
  });

  const compIntRes = db
    .prepare(
      `INSERT INTO interviews (
        user_id, application_id, interview_type, status, scheduled_date, scheduled_time,
        duration_minutes, location_or_link, interviewer_name, prep_checklist, questions, feedback
      ) VALUES (?, ?, 'final', 'completed', ?, '11:30', 45, ?, 'Neha Kapoor', ?, ?, ?)`
    )
    .run(
      userId,
      createdApps[2].id,
      completedDate,
      'https://meet.example.com/summit-final',
      JSON.stringify([{ id: 'chk-3', label: 'Prepare architecture walkthrough', done: true }]),
      'Asked about data pipeline reliability.',
      'Positive discussion on ownership and collaboration.'
    );
  syncInterviewReminders(db, {
    userId,
    interview: {
      id: Number(compIntRes.lastInsertRowid),
      application_id: createdApps[2].id,
      interview_type: 'final',
      status: 'completed',
      scheduled_date: completedDate,
      scheduled_time: '11:30',
    },
    application: createdApps[2],
    userTimezone: tz,
  });

  // Sample recruiter contact + interaction + follow-up
  const followUpDate = addDaysToDateString(today, 3);
  const contactRes = db
    .prepare(
      `INSERT INTO recruiter_contacts (
        user_id, name, company, designation, email, phone, linkedin_url,
        status, next_follow_up_date, last_contacted_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting_reply', ?, ?, ?)`
    )
    .run(
      userId,
      'Ananya Verma',
      'Northwind Cloud',
      'Senior Technical Recruiter',
      'ananya.verma@northwind.example',
      '+91-98000-00001',
      'https://linkedin.com/in/ananya-verma-demo',
      followUpDate,
      addDaysToDateString(today, -1),
      'Primary recruiter coordinating the Full-Stack interview loop.'
    );
  const contactId = Number(contactRes.lastInsertRowid);

  db.prepare(
    `INSERT INTO application_contacts (user_id, application_id, contact_id) VALUES (?, ?, ?)`
  ).run(userId, createdApps[0].id, contactId);

  db.prepare(
    `INSERT INTO recruiter_interactions (
      user_id, contact_id, application_id, interaction_type, summary, notes, interaction_date
    ) VALUES (?, ?, ?, 'call', 'Introductory recruiter screen', 'Confirmed technical round schedule.', ?)`
  ).run(userId, contactId, createdApps[0].id, addDaysToDateString(today, -1));

  syncContactFollowUpReminder(db, {
    userId,
    contact: {
      id: contactId,
      name: 'Ananya Verma',
      company: 'Northwind Cloud',
      status: 'waiting_reply',
      next_follow_up_date: followUpDate,
    },
    userTimezone: tz,
  });

  // One sample unread in-app notification for immediate UI demonstration
  db.prepare(
    `INSERT OR IGNORE INTO notifications (
      user_id, application_id, type, title, message, dedupe_key, is_read
    ) VALUES (?, ?, 'system', ?, ?, ?, 0)`
  ).run(
    userId,
    createdApps[0].id,
    'Welcome to Job Track Pro Demo',
    'Sample applications, interviews, documents, and recruiter contacts are ready for presentation.',
    `demo:welcome:${userId}`
  );

  return { seeded: true, candidateEmail: DEMO_CANDIDATE_EMAIL, adminEmail: DEMO_ADMIN_EMAIL };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const db = initDatabase(env.dbPath);
    const result = await seedDemoData(db, env.uploadDir);
    console.log(
      result.seeded
        ? `Demo data seeded for ${result.candidateEmail} and ${result.adminEmail}`
        : `Demo data already present for ${result.candidateEmail} (existing records preserved)`
    );
  } finally {
    closeDb();
  }
}
