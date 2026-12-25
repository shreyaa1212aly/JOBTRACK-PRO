import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import PDFDocument from 'pdfkit';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-matcher-suite-12345';
process.env.GEMINI_API_KEY = '';

const { initDatabase, runMigrations } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

function buildSyntheticPdfBuffer(text) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.text(text);
    doc.end();
  });
}

function makeGeminiJsonResponse(obj, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(obj) }],
          },
          finishReason: 'STOP',
        },
      ],
    }),
    {
      status,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}

const SAMPLE_MATCH_OUTPUT = {
  compatibility_score: 82,
  parsed_resume: {
    skills: ['Node.js', 'Express', 'SQLite', 'React'],
    education: ['B.S. Computer Science'],
    projects: ['JobTrack Pro Career Platform'],
    experience: ['Built REST APIs with Node.js, Express, and SQLite.'],
  },
  scoring_methodology: {
    summary: 'Weighted evaluation across core backend skills, experience evidence, and keyword coverage.',
    weights: [
      {
        category: 'Core Technical Skills',
        score: 85,
        weight_pct: 50,
        rationale: 'Strong match on Node.js and SQL, missing Kubernetes experience.',
      },
      {
        category: 'Role Experience & Impact',
        score: 79,
        weight_pct: 50,
        rationale: 'Demonstrated API ownership; cloud orchestration depth is missing.',
      },
    ],
  },
  skill_matches: [
    {
      skill: 'Node.js',
      category: 'Backend',
      match_level: 'matched',
      score: 95,
      evidence_in_resume: 'Built REST APIs with Node.js and Express.',
      jd_requirement: '3+ years building Node.js backend services.',
    },
    {
      skill: 'Kubernetes',
      category: 'Infrastructure',
      match_level: 'missing',
      score: 20,
      evidence_in_resume: '',
      jd_requirement: 'Experience deploying services to Kubernetes clusters.',
    },
  ],
  matched_keywords: ['Node.js', 'Express', 'REST APIs', 'SQLite'],
  missing_keywords: ['Kubernetes', 'Terraform'],
  strengths: ['Direct production experience building Node.js and Express APIs.'],
  weaknesses: ['No explicit mention of Kubernetes or Infrastructure-as-Code tools.'],
  recommendations: [
    'Highlight API throughput or reliability metrics in your Node.js experience bullets.',
    'Address Kubernetes familiarity or container deployment workflows if applicable.',
  ],
  bullet_improvements: [
    {
      target_section: 'Experience',
      original_bullet: 'Built REST APIs with Node.js, Express, and SQLite.',
      improved_bullet:
        'Designed and implemented modular REST APIs using Node.js, Express, and SQLite with schema validation and strict data scoping.',
      rationale: 'Clarifies architectural scope and security boundaries without inventing metrics.',
    },
  ],
  interview_prep_focus: {
    recommended_type: 'System Design',
    suggested_difficulty: 'medium',
    focus_topics: ['Container orchestration basics', 'Node.js API scalability'],
    practice_questions: [
      'How would you containerize and scale a Node.js REST service behind a load balancer?',
    ],
  },
};

describe('AI Resume & Job Matcher API (/api/resume-matcher)', () => {
  let db;
  let uploadDir;
  let emailTransport;
  let userA;
  let userB;

  beforeEach(async () => {
    db = initDatabase(':memory:');
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-matcher-test-'));
    emailTransport = createMockEmailTransport();
    const baseApp = createApp({ db, uploadDir, emailTransport });

    userA = await registerAndVerifyUser(baseApp, emailTransport, {
      name: 'Alice Matcher',
      email: 'alice.matcher@example.com',
      password: 'StrongPassword123',
      target_role: 'Backend Engineer',
    });

    userB = await registerAndVerifyUser(baseApp, emailTransport, {
      name: 'Bob Matcher',
      email: 'bob.matcher@example.com',
      password: 'StrongPassword123',
      target_role: 'Frontend Engineer',
    });
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = '';
    if (db && db.isOpen) db.close();
    if (uploadDir && fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  it('requires authentication on all resume-matcher routes', async () => {
    const app = createApp({ db, uploadDir, emailTransport });
    for (const reqCall of [
      request(app).get('/api/resume-matcher/status'),
      request(app).get('/api/resume-matcher/analyses'),
      request(app).post('/api/resume-matcher/analyze').send({
        document_id: 1,
        job_description: 'Looking for a Backend Engineer with Node.js and SQL experience.',
      }),
      request(app).get('/api/resume-matcher/analyses/1'),
      request(app).delete('/api/resume-matcher/analyses/1'),
    ]) {
      const res = await reqCall;
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('non-destructively migrates a 009 database to 010_resume_matcher idempotently', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-mig-010-'));
    const legacyDbPath = path.join(tempDir, 'legacy.db');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(legacyDbPath);
      legacyDb.exec(`
        CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')));
        CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL);
        CREATE TABLE job_applications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, company TEXT NOT NULL, role_title TEXT NOT NULL);
        CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, document_type TEXT NOT NULL);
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
      ]) {
        legacyDb.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(ver);
      }

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      assert.ok(firstRun.appliedVersions.includes('010_resume_matcher'));
      assert.ok(firstRun.appliedVersions.includes('011_session_revocation'));

      const repeatRun = runMigrations(legacyDb);
      assert.equal(repeatRun.applied, false);
      assert.deepEqual(repeatRun.appliedVersions, []);
    } finally {
      if (legacyDb && legacyDb.isOpen) legacyDb.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('validates inputs, handles unreadable/empty resumes (422), and enforces document/application ownership (404)', async () => {
    const app = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: {
        providerOptions: { apiKey: 'test-key', fetchFn: async () => makeGeminiJsonResponse(SAMPLE_MATCH_OUTPUT) },
      },
    });

    // Validation error on short JD
    const badRes = await request(app)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ document_id: 1, job_description: 'too short' });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.error.code, 'VALIDATION_ERROR');

    // Empty TXT resume uploaded by userA -> 422 DOCUMENT_EXTRACTION_FAILED
    const emptyDocRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('name', 'Empty Resume')
      .field('document_type', 'resume')
      .attach('file', Buffer.from('   \n  ', 'utf8'), 'empty.txt');
    assert.equal(emptyDocRes.status, 201);

    const emptyMatchRes = await request(app)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        document_id: emptyDocRes.body.document.id,
        job_description: 'Seeking a Node.js and SQLite backend engineer with strong REST API skills.',
      });
    assert.equal(emptyMatchRes.status, 422);
    assert.equal(emptyMatchRes.body.error.code, 'DOCUMENT_EXTRACTION_FAILED');

    // UserA uploads valid PDF resume
    const pdfBuf = await buildSyntheticPdfBuffer(
      'Alice Matcher. Skills: Node.js, Express, SQLite. Built REST APIs with Node.js.'
    );
    const pdfDocRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('name', 'Alice Resume')
      .field('document_type', 'resume')
      .attach('file', pdfBuf, 'alice-resume.pdf');
    assert.equal(pdfDocRes.status, 201);

    // UserB cannot analyze UserA's document -> 404
    const crossDocRes = await request(app)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        document_id: pdfDocRes.body.document.id,
        job_description: 'Seeking a Node.js and SQLite backend engineer with strong REST API skills.',
      });
    assert.equal(crossDocRes.status, 404);
    assert.equal(crossDocRes.body.error.code, 'NOT_FOUND');
  });

  it('handles missing AI key (503), malformed AI JSON (502), timeouts (504), and rate limits (429)', async () => {
    const appNoKey = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: { providerOptions: { apiKey: '' } },
    });

    const statusRes = await request(appNoKey)
      .get('/api/resume-matcher/status')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.configured, false);

    const docRes = await request(appNoKey)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('name', 'TXT Resume')
      .field('document_type', 'resume')
      .attach('file', Buffer.from('Alice Matcher\nSkills: Node.js, Express, SQLite\nExperience: Built REST APIs.'), 'resume.txt');
    assert.equal(docRes.status, 201);
    const docId = docRes.body.document.id;

    const validBody = {
      document_id: docId,
      target_role: 'Backend Engineer',
      job_description: 'Looking for a Backend Engineer experienced in Node.js, Express, SQLite, and REST API design.',
    };

    const unconfiguredRes = await request(appNoKey)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(validBody);
    assert.equal(unconfiguredRes.status, 503);
    assert.equal(unconfiguredRes.body.error.code, 'AI_UNAVAILABLE');

    // Malformed AI JSON -> 502
    const appBadJson = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: {
        providerOptions: {
          apiKey: 'test-key',
          fetchFn: async () => makeGeminiJsonResponse({ compatibility_score: 'not-a-number' }),
        },
      },
    });
    const badJsonRes = await request(appBadJson)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(validBody);
    assert.equal(badJsonRes.status, 502);
    assert.equal(badJsonRes.body.error.code, 'AI_INVALID_RESPONSE');

    // Timeout -> 504
    const appTimeout = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: {
        providerOptions: {
          apiKey: 'test-key',
          fetchFn: async () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            throw err;
          },
        },
      },
    });
    const timeoutRes = await request(appTimeout)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(validBody);
    assert.equal(timeoutRes.status, 504);
    assert.equal(timeoutRes.body.error.code, 'AI_TIMEOUT');

    // Rate limit -> 429
    const appRateLimited = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: {
        rateLimitWindowMs: 60_000,
        rateLimitMaxRequests: 1,
        providerOptions: {
          apiKey: 'test-key',
          fetchFn: async () => makeGeminiJsonResponse(SAMPLE_MATCH_OUTPUT),
        },
      },
    });
    const first = await request(appRateLimited)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(validBody);
    assert.equal(first.status, 201);
    const second = await request(appRateLimited)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send(validBody);
    assert.equal(second.status, 429);
    assert.equal(second.body.error.code, 'RATE_LIMITED');
  });

  it('analyzes resume + JD, persists history, isolates users, and deletes analyses', async () => {
    const app = createApp({
      db,
      uploadDir,
      emailTransport,
      resumeMatcherOptions: {
        providerOptions: {
          apiKey: 'test-key',
          model: 'gemini-3.5-flash-lite',
          fetchFn: async () => makeGeminiJsonResponse(SAMPLE_MATCH_OUTPUT),
        },
      },
    });

    const statusRes = await request(app)
      .get('/api/resume-matcher/status')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.configured, true);
    assert.equal(statusRes.body.model, 'gemini-3.5-flash-lite');

    // Create application + upload PDF resume
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ company: 'Northwind Cloud', role_title: 'Platform Engineer', status: 'Applied' });
    assert.equal(appRes.status, 201);
    const applicationId = appRes.body.application.id;

    const pdfBuf = await buildSyntheticPdfBuffer(
      'Alice Matcher. B.S. Computer Science. Skills: Node.js, Express, SQLite, React. Built REST APIs with Node.js, Express, and SQLite.'
    );
    const docRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('name', 'Platform Resume')
      .field('document_type', 'resume')
      .attach('file', pdfBuf, 'platform-resume.pdf');
    assert.equal(docRes.status, 201);
    const documentId = docRes.body.document.id;

    const analyzeRes = await request(app)
      .post('/api/resume-matcher/analyze')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        document_id: documentId,
        application_id: applicationId,
        job_description:
          'We are hiring a Platform Engineer with Node.js, Express, SQLite, Kubernetes, and Terraform skills.',
      });
    assert.equal(analyzeRes.status, 201);
    const created = analyzeRes.body.analysis;
    assert.equal(created.compatibility_score, 82);
    assert.match(created.score_disclaimer, /not a guaranteed ats/i);
    assert.equal(created.target_role, 'Platform Engineer');
    assert.equal(created.company_name, 'Northwind Cloud');
    assert.equal(created.resume_filename, 'platform-resume.pdf');
    assert.deepEqual(created.missing_keywords, ['Kubernetes', 'Terraform']);
    assert.equal(created.bullet_improvements.length, 1);

    // List analyses with filter
    const listRes = await request(app)
      .get(`/api/resume-matcher/analyses?application_id=${applicationId}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.analyses.length, 1);
    assert.equal(listRes.body.analyses[0].id, created.id);

    // Cross-user isolation on GET and DELETE
    const userBList = await request(app)
      .get('/api/resume-matcher/analyses')
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(userBList.status, 200);
    assert.equal(userBList.body.analyses.length, 0);

    const userBGet = await request(app)
      .get(`/api/resume-matcher/analyses/${created.id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(userBGet.status, 404);

    const userBDel = await request(app)
      .delete(`/api/resume-matcher/analyses/${created.id}`)
      .set('Authorization', `Bearer ${userB.token}`);
    assert.equal(userBDel.status, 404);

    // Owner GET & DELETE
    const ownerGet = await request(app)
      .get(`/api/resume-matcher/analyses/${created.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(ownerGet.status, 200);
    assert.equal(ownerGet.body.analysis.id, created.id);

    const ownerDel = await request(app)
      .delete(`/api/resume-matcher/analyses/${created.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(ownerDel.status, 200);

    const afterDel = await request(app)
      .get('/api/resume-matcher/analyses')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(afterDel.body.analyses.length, 0);
  });
});
