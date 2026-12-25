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
process.env.JWT_SECRET = 'test-jwt-secret-key-for-trainer-suite-12345';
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

function makeJsonResponse(obj, status = 200) {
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

describe('Phase 2 AI Interview Trainer API (/api/interview-trainer)', () => {
  let db;
  let uploadDir;
  let emailTransport;
  let userA;
  let userB;

  beforeEach(async () => {
    db = initDatabase(':memory:');
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-trainer-test-'));
    emailTransport = createMockEmailTransport();
    const baseApp = createApp({ db, uploadDir, emailTransport });

    userA = await registerAndVerifyUser(baseApp, emailTransport, {
      name: 'Alice Trainer',
      email: 'alice.trainer@example.com',
      password: 'StrongPassword123',
      target_role: 'Full-Stack Engineer',
    });

    userB = await registerAndVerifyUser(baseApp, emailTransport, {
      name: 'Bob Trainer',
      email: 'bob.trainer@example.com',
      password: 'StrongPassword123',
      target_role: 'Backend Engineer',
    });
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = '';
    if (db && db.isOpen) db.close();
    if (uploadDir && fs.existsSync(uploadDir)) {
      fs.rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  it('requires authentication on all interview-trainer routes', async () => {
    const app = createApp({ db, uploadDir, emailTransport });
    for (const reqCall of [
      request(app).get('/api/interview-trainer/status'),
      request(app).get('/api/interview-trainer/sessions'),
      request(app).post('/api/interview-trainer/sessions').send({
        target_role: 'Backend Engineer',
        interview_type: 'Technical',
      }),
      request(app).get('/api/interview-trainer/sessions/1'),
      request(app).post('/api/interview-trainer/sessions/1/answer').send({ answer: 'Test' }),
      request(app).post('/api/interview-trainer/sessions/1/finish'),
      request(app).delete('/api/interview-trainer/sessions/1'),
    ]) {
      const res = await reqCall;
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('non-destructively migrates a 007 database to 008_ai_interview_trainer idempotently', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobtrack-mig008-'));
    const dbPath = path.join(tempDir, 'mig008.db');
    let legacyDb;
    try {
      legacyDb = new DatabaseSync(dbPath);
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
      `);
      for (const ver of [
        '001_initial_schema',
        '002_interviews',
        '003_timezone_reminders_notifications',
        '004_documents',
        '005_recruiter_contacts',
        '006_admin_rbac',
        '007_email_verification',
      ]) {
        legacyDb.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(ver);
      }

      const firstRun = runMigrations(legacyDb);
      assert.equal(firstRun.applied, true);
      for (const expectedVersion of [
        '008_ai_interview_trainer',
        '009_interview_trainer_voice_mode',
        '010_resume_matcher',
        '011_session_revocation',
      ]) {
        assert.ok(
          firstRun.appliedVersions.includes(expectedVersion),
          `Expected ${expectedVersion} to be applied`
        );
      }

      const repeatRun = runMigrations(legacyDb);
      assert.equal(repeatRun.applied, false);
      assert.deepEqual(repeatRun.appliedVersions, []);
    } finally {
      if (legacyDb && legacyDb.isOpen) legacyDb.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('handles missing AI key (503), malformed AI JSON (502), and timeouts (504) without creating partial sessions', async () => {
    const unconfiguredApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: { providerOptions: { apiKey: '' } },
    });

    const statusOff = await request(unconfiguredApp)
      .get('/api/interview-trainer/status')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(statusOff.status, 200);
    assert.equal(statusOff.body.configured, false);

    const failStart = await request(unconfiguredApp)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Backend Engineer',
        experience_level: 'mid',
        interview_type: 'Technical',
        difficulty: 'medium',
      });
    assert.equal(failStart.status, 503);
    assert.equal(failStart.body.error.code, 'AI_UNAVAILABLE');

    const sessionsCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM interview_trainer_sessions WHERE user_id = ?')
      .get(userA.user.id).cnt;
    assert.equal(sessionsCount, 0);

    // Malformed AI JSON -> 502 AI_INVALID_RESPONSE
    const badJsonApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        providerOptions: {
          apiKey: 'fake-test-key',
          fetchFn: async () =>
            new Response(
              JSON.stringify({
                candidates: [{ content: { parts: [{ text: 'not-valid-json' }] }, finishReason: 'STOP' }],
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            ),
        },
      },
    });
    const badStart = await request(badJsonApp)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Backend Engineer',
        interview_type: 'Technical',
      });
    assert.equal(badStart.status, 502);
    assert.equal(badStart.body.error.code, 'AI_INVALID_RESPONSE');

    // Timeout -> 504 AI_TIMEOUT
    const timeoutApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        providerOptions: {
          apiKey: 'fake-test-key',
          timeoutMs: 20,
          fetchFn: (_url, init) =>
            new Promise((_resolve, reject) => {
              init.signal.addEventListener('abort', () => {
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            }),
        },
      },
    });
    const timeoutRes = await request(timeoutApp)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Backend Engineer',
        interview_type: 'Technical',
      });
    assert.equal(timeoutRes.status, 504);
    assert.equal(timeoutRes.body.error.code, 'AI_TIMEOUT');
  });

  it('completes full interview lifecycle with resume/application context, follow-ups, final report, history trends, and strict user isolation', async () => {
    const capturedPrompts = [];
    let callStep = 0;

    const app = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        providerOptions: {
          apiKey: 'fake-gemini-key',
          model: 'gemini-3.5-flash-lite',
          fetchFn: async (_url, init) => {
            const parsed = JSON.parse(init.body);
            const promptText = parsed.contents[0].parts[0].text;
            capturedPrompts.push(promptText);
            callStep += 1;

            if (callStep === 1) {
              return makeJsonResponse({
                question_text: 'Walk me through how you designed Node.js APIs with SQLite transactions.',
                question_topic: 'Backend Architecture',
                is_follow_up: false,
              });
            }
            if (callStep === 2) {
              return makeJsonResponse({
                evaluation: {
                  overall_score: 78,
                  communication_score: 82,
                  technical_accuracy_score: 76,
                  relevance_score: 80,
                  strengths: ['Mentioned transaction atomicity'],
                  weaknesses: ['Could quantify latency improvements'],
                  feedback: 'Clear explanation of ACID transactions; add concrete metrics.',
                  suggested_answer:
                    'Explain connection pooling, savepoints, and p95 latency gains under load.',
                  recommendations: ['Include measurable impact metrics in technical stories'],
                },
                next_question: {
                  question_text: 'How did you handle lock contention or busy timeouts under concurrent writes?',
                  question_topic: 'Concurrency Follow-Up',
                  is_follow_up: true,
                },
              });
            }
            if (callStep === 3) {
              return makeJsonResponse({
                evaluation: {
                  overall_score: 86,
                  communication_score: 88,
                  technical_accuracy_score: 85,
                  relevance_score: 86,
                  strengths: ['Explained WAL mode and busy_timeout'],
                  weaknesses: ['Minor gap on retry backoff'],
                  feedback: 'Strong practical SQLite concurrency knowledge.',
                  suggested_answer:
                    'Pair WAL mode and busy_timeout=5000 with bounded exponential retry for write bursts.',
                  recommendations: ['Describe retry jitter strategies'],
                },
                next_question: {
                  question_text: 'How do you structure validation and authorization boundaries in Express?',
                  question_topic: 'API Security',
                  is_follow_up: false,
                },
              });
            }
            if (callStep === 4) {
              return makeJsonResponse({
                overall_score: 90,
                communication_score: 90,
                technical_accuracy_score: 92,
                relevance_score: 88,
                strengths: ['Clear Zod validation + user_id ownership checks'],
                weaknesses: ['Could mention rate limiting'],
                feedback: 'Very crisp security boundary breakdown.',
                suggested_answer:
                  'Combine Zod schema validation, JWT middleware, ownership assertions, and per-user rate limits.',
                recommendations: ['Call out rate limiting and audit trails proactively'],
              });
            }
            if (callStep === 5) {
              return makeJsonResponse({
                summary: 'Solid backend engineering mastery with strong SQLite and API security fundamentals.',
                readiness_level: 'interview_ready',
                strengths: ['Transaction safety', 'Clear communication', 'Ownership boundaries'],
                weaknesses: ['Quantifying performance metrics'],
                recommendations: ['Add p95 latency metrics to architecture stories'],
              });
            }
            // Second session (Behavioral) for trend tracking
            if (callStep === 6) {
              return makeJsonResponse({
                question_text: 'Tell me about a time you resolved a disagreement in code review.',
                question_topic: 'Collaboration',
                is_follow_up: false,
              });
            }
            if (callStep === 7) {
              return makeJsonResponse({
                evaluation: {
                  overall_score: 92,
                  communication_score: 94,
                  technical_accuracy_score: null,
                  relevance_score: 90,
                  strengths: ['Used clear STAR structure'],
                  weaknesses: ['Slightly long setup'],
                  feedback: 'Well-structured behavioral answer with strong empathy.',
                  suggested_answer: 'Keep situation concise and emphasize measurable team outcome.',
                  recommendations: ['Trim context to 20% of answer'],
                },
                next_question: {
                  question_text: 'How do you handle shifting deadlines mid-sprint?',
                  question_topic: 'Prioritization',
                  is_follow_up: false,
                },
              });
            }
            return makeJsonResponse({
              summary: 'Strong behavioral clarity and conflict resolution.',
              readiness_level: 'strong_hire_signal',
              strengths: ['STAR framing'],
              weaknesses: ['Conciseness in setup'],
              recommendations: ['Lead with impact'],
            });
          },
        },
      },
    });

    // Create application + upload resume PDF for User A
    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Northwind Cloud',
        role_title: 'Senior Node.js Engineer',
        status: 'Interviewing',
      });
    assert.equal(appRes.status, 201);
    const applicationId = appRes.body.application.id;

    const pdfBuf = await buildSyntheticPdfBuffer(
      'Alice Resume: Built Node.js microservices, SQLite WAL pipelines, and React apps.'
    );
    const docRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('name', 'Alice SWE Resume')
      .field('document_type', 'resume')
      .attach('file', pdfBuf, { filename: 'alice-resume.pdf', contentType: 'application/pdf' });
    assert.equal(docRes.status, 201);
    const documentId = docRes.body.document.id;

    // User B cannot use User A's application or document
    const hijackApp = await request(app)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        target_role: 'Backend Engineer',
        interview_type: 'Technical',
        application_id: applicationId,
      });
    assert.equal(hijackApp.status, 404);

    // Start 3-question Technical session for User A
    const startRes = await request(app)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Senior Node.js Engineer',
        experience_level: 'senior',
        interview_type: 'Technical',
        difficulty: 'hard',
        question_count: 3,
        application_id: applicationId,
        document_id: documentId,
        job_description: 'Looking for Node.js, SQLite, and REST security expertise.',
      });
    assert.equal(startRes.status, 201);
    assert.equal(startRes.body.session.status, 'in_progress');
    assert.equal(startRes.body.session.has_resume_context, true);
    assert.equal(startRes.body.session.resume_filename, 'alice-resume.pdf');
    assert.equal(startRes.body.currentTurn.turn_index, 1);
    assert.ok(capturedPrompts[0].includes('Alice Resume'));
    const sessionId = startRes.body.session.id;

    // User B cannot read, answer, finish, or delete User A's session
    assert.equal(
      (
        await request(app)
          .get(`/api/interview-trainer/sessions/${sessionId}`)
          .set('Authorization', `Bearer ${userB.token}`)
      ).status,
      404
    );
    assert.equal(
      (
        await request(app)
          .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
          .set('Authorization', `Bearer ${userB.token}`)
          .send({ answer: 'Hijack' })
      ).status,
      404
    );

    // Submit Answer 1 -> receives evaluation + follow-up Q2
    const ans1 = await request(app)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ answer: 'I used explicit SQLite transactions with savepoints for multi-step writes.' });
    assert.equal(ans1.status, 200);
    assert.equal(ans1.body.currentTurn.turn_index, 2);
    assert.equal(ans1.body.currentTurn.is_follow_up, true);
    assert.equal(ans1.body.latestTurnEvaluation.overall_score, 78);

    // Submit Answer 2 -> receives evaluation + Q3
    const ans2 = await request(app)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ answer: 'I enabled WAL mode and busy_timeout=5000 to avoid write lock errors.' });
    assert.equal(ans2.status, 200);
    assert.equal(ans2.body.currentTurn.turn_index, 3);

    // Submit Final Answer 3 -> completes session & generates aggregate report
    const ans3 = await request(app)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ answer: 'I validate requests with Zod and scope every SQL query by req.user.id.' });
    assert.equal(ans3.status, 200);
    assert.equal(ans3.body.session.status, 'completed');
    assert.equal(ans3.body.currentTurn, null);
    assert.equal(ans3.body.session.overall_score, 85); // avg(78,86,90) = 84.67 -> 85
    assert.equal(ans3.body.session.communication_score, 87); // avg(82,88,90) = 86.67 -> 87
    assert.equal(ans3.body.session.technical_accuracy_score, 84); // avg(76,85,92) = 84.33 -> 84
    assert.equal(ans3.body.session.final_report.readiness_level, 'interview_ready');

    // Start and finish early a 2nd session (Behavioral) to verify trend calculation
    const start2 = await request(app)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Senior Node.js Engineer',
        interview_type: 'Behavioral',
        difficulty: 'medium',
        question_count: 3,
      });
    assert.equal(start2.status, 201);
    const session2Id = start2.body.session.id;

    await request(app)
      .post(`/api/interview-trainer/sessions/${session2Id}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ answer: 'Used STAR method to resolve API schema disagreement constructively.' });

    const finish2 = await request(app)
      .post(`/api/interview-trainer/sessions/${session2Id}/finish`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(finish2.status, 200);
    assert.equal(finish2.body.session.status, 'completed');
    assert.equal(finish2.body.session.overall_score, 92);
    assert.equal(finish2.body.session.technical_accuracy_score, null);
    assert.equal(finish2.body.turns.length, 1); // trailing unanswered Q2 cleaned up

    // List history & verify score trend
    const historyRes = await request(app)
      .get('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(historyRes.status, 200);
    assert.equal(historyRes.body.sessions.length, 2);
    assert.equal(historyRes.body.summary.completedCount, 2);
    assert.equal(historyRes.body.summary.averageScore, 89); // avg(85, 92) = 88.5 -> 89
    assert.equal(historyRes.body.summary.bestScore, 92);
    assert.equal(historyRes.body.summary.scoreDelta, 7); // 92 - 85
    assert.equal(historyRes.body.summary.scoreTrend.length, 2);

    // Delete session 2
    const delRes = await request(app)
      .delete(`/api/interview-trainer/sessions/${session2Id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(delRes.status, 200);

    const afterDel = await request(app)
      .get('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(afterDel.body.sessions.length, 1);
  });

  it('reports voice provider status, transcribes voice answers, speaks questions via Gnani TTS, handles missing/failed providers, and prevents duplicate submissions', async () => {
    const buildTestWavBuffer = (durationSeconds = 0.5, sampleRate = 16000) => {
      const numSamples = Math.floor(sampleRate * durationSeconds);
      const dataSize = numSamples * 2;
      const buf = Buffer.alloc(44 + dataSize);
      buf.write('RIFF', 0, 4, 'ascii');
      buf.writeUInt32LE(36 + dataSize, 4);
      buf.write('WAVE', 8, 4, 'ascii');
      buf.write('fmt ', 12, 4, 'ascii');
      buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20);
      buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(sampleRate, 24);
      buf.writeUInt32LE(sampleRate * 2, 28);
      buf.writeUInt16LE(2, 32);
      buf.writeUInt16LE(16, 34);
      buf.write('data', 36, 4, 'ascii');
      buf.writeUInt32LE(dataSize, 40);
      return buf;
    };

    // 1. Missing GNANI_API_KEY -> status.voice.configured === false and 503 on /voice/transcribe and /voice/speak
    const unconfiguredApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        providerOptions: { apiKey: 'gemini-ok' },
        sttOptions: { apiKey: '' },
      },
    });

    const statusOff = await request(unconfiguredApp)
      .get('/api/interview-trainer/status')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(statusOff.status, 200);
    assert.equal(statusOff.body.configured, true);
    assert.equal(statusOff.body.voice.configured, false);
    assert.equal(statusOff.body.voice.sttConfigured, false);
    assert.equal(statusOff.body.voice.ttsConfigured, false);

    const noKeySpeak = await request(unconfiguredApp)
      .post('/api/interview-trainer/voice/speak')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ text: 'Explain how event loop phases work.' });
    assert.equal(noKeySpeak.status, 503);
    assert.equal(noKeySpeak.body.error.code, 'VOICE_UNAVAILABLE');

    const wavBuf = buildTestWavBuffer(0.6);
    const noKeyTranscribe = await request(unconfiguredApp)
      .post('/api/interview-trainer/voice/transcribe')
      .set('Authorization', `Bearer ${userA.token}`)
      .attach('audio', wavBuf, { filename: 'answer.wav', contentType: 'audio/wav' });
    assert.equal(noKeyTranscribe.status, 503);
    assert.equal(noKeyTranscribe.body.error.code, 'STT_UNAVAILABLE');

    // 2. Configured Gnani STT + TTS + duplicate submission guard
    let resolveSlowAi;
    let notifySlowAiStarted;
    let slowAiMode = false;
    const slowAiStartedPromise = new Promise((resolve) => {
      notifySlowAiStarted = resolve;
    });
    const mockTtsWav = buildTestWavBuffer(0.25, 48000);

    const voiceApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        providerOptions: {
          apiKey: 'gemini-ok',
          fetchFn: async () => {
            if (slowAiMode) {
              notifySlowAiStarted();
              return new Promise((resolve) => {
                resolveSlowAi = () =>
                  resolve(
                    makeJsonResponse({
                      evaluation: {
                        overall_score: 84,
                        communication_score: 86,
                        technical_accuracy_score: 82,
                        relevance_score: 85,
                        strengths: ['Good concurrency overview'],
                        weaknesses: ['Could mention backpressure'],
                        feedback: 'Solid answer.',
                        suggested_answer: 'Include bounded queues and backpressure.',
                        recommendations: ['Mention queue limits'],
                      },
                      next_question: {
                        question_text: 'How would you handle backpressure across workers?',
                        question_topic: 'Backpressure',
                        is_follow_up: true,
                      },
                    })
                  );
              });
            }
            return makeJsonResponse({
              question_text: 'Describe how you scale WebSockets horizontally.',
              question_topic: 'Distributed Systems',
              is_follow_up: false,
            });
          },
        },
        sttOptions: {
          apiKey: 'gnani-test-key',
          fetchFn: async (url, init) => {
            assert.equal(init.headers['X-API-Key-ID'], 'gnani-test-key');
            if (String(url).endsWith('/api/v1/tts/inference')) {
              const ttsBody = JSON.parse(init.body);
              assert.equal(ttsBody.model, 'timbre-v3.0');
              assert.equal(ttsBody.voice, 'Shivani');
              assert.equal(ttsBody.speed, 1);
              assert.equal(ttsBody.audio_config.container, 'wav');
              return new Response(mockTtsWav, {
                status: 200,
                headers: { 'Content-Type': 'audio/wav' },
              });
            }
            if (String(url).endsWith('/stt/v3')) {
              return new Response(
                JSON.stringify({
                  success: true,
                  transcript: 'We use Redis pub sub to fan out socket events across instances.',
                  model: 'prisma-v3.0',
                  detected_language_code: 'en-IN',
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
              );
            }
            return new Response('Not Found', { status: 404 });
          },
        },
      },
    });

    const statusOn = await request(voiceApp)
      .get('/api/interview-trainer/status')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(statusOn.status, 200);
    assert.equal(statusOn.body.voice.configured, true);
    assert.equal(statusOn.body.voice.ttsModel, 'timbre-v3.0');

    // Start Voice Mode session
    const startVoice = await request(voiceApp)
      .post('/api/interview-trainer/sessions')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        target_role: 'Staff Backend Engineer',
        interview_type: 'System Design',
        difficulty: 'hard',
        question_count: 3,
        preferred_mode: 'voice',
      });
    assert.equal(startVoice.status, 201);
    assert.equal(startVoice.body.session.preferred_mode, 'voice');
    const sessionId = startVoice.body.session.id;
    const q1Id = startVoice.body.currentTurn.id;

    // Cross-user isolation on /voice/speak and /voice/transcribe when sessionId is passed
    const crossSpeak = await request(voiceApp)
      .post('/api/interview-trainer/voice/speak')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({ text: 'Hello', sessionId });
    assert.equal(crossSpeak.status, 404);

    const crossTranscribe = await request(voiceApp)
      .post('/api/interview-trainer/voice/transcribe')
      .set('Authorization', `Bearer ${userB.token}`)
      .field('sessionId', String(sessionId))
      .attach('audio', wavBuf, { filename: 'answer.wav', contentType: 'audio/wav' });
    assert.equal(crossTranscribe.status, 404);

    // Owner speaks question via Gnani TTS -> returns audio/wav binary
    const speakRes = await request(voiceApp)
      .post('/api/interview-trainer/voice/speak')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        text: startVoice.body.currentTurn.question_text,
        sessionId,
        languageCode: 'en-IN',
      });
    assert.equal(speakRes.status, 200);
    assert.ok(String(speakRes.headers['content-type']).includes('audio/wav'));
    assert.ok(Buffer.isBuffer(speakRes.body) && speakRes.body.length > 44);

    // Owner transcribes spoken answer -> leaves zero files in uploadDir
    const filesBefore = fs.readdirSync(uploadDir).length;
    const sttRes = await request(voiceApp)
      .post('/api/interview-trainer/voice/transcribe')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('sessionId', String(sessionId))
      .field('languageCode', 'en-IN')
      .attach('audio', wavBuf, { filename: 'answer.wav', contentType: 'audio/wav' });
    assert.equal(sttRes.status, 200);
    assert.equal(
      sttRes.body.transcript,
      'We use Redis pub sub to fan out socket events across instances.'
    );
    assert.equal(fs.readdirSync(uploadDir).length, filesBefore);

    // Concurrent duplicate submission prevention (409 SUBMISSION_IN_PROGRESS) + stale turn_id (409 DUPLICATE_SUBMISSION)
    slowAiMode = true;
    const firstSubmitPromise = request(voiceApp)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        answer: sttRes.body.transcript,
        answer_source: 'voice',
        turn_id: q1Id,
      })
      .then((res) => res);

    await slowAiStartedPromise;

    const concurrentSubmit = await request(voiceApp)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        answer: sttRes.body.transcript,
        answer_source: 'voice',
        turn_id: q1Id,
      });
    assert.equal(concurrentSubmit.status, 409);
    assert.equal(concurrentSubmit.body.error.code, 'SUBMISSION_IN_PROGRESS');

    resolveSlowAi();
    const firstSubmitRes = await firstSubmitPromise;
    assert.equal(firstSubmitRes.status, 200);
    assert.equal(firstSubmitRes.body.latestTurnEvaluation.answer_source, 'voice');
    assert.equal(firstSubmitRes.body.currentTurn.turn_index, 2);

    // Re-submitting against stale turn_id q1Id returns 409 DUPLICATE_SUBMISSION
    const staleSubmit = await request(voiceApp)
      .post(`/api/interview-trainer/sessions/${sessionId}/answer`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        answer: 'Duplicate attempt',
        answer_source: 'voice',
        turn_id: q1Id,
      });
    assert.equal(staleSubmit.status, 409);
    assert.equal(staleSubmit.body.error.code, 'DUPLICATE_SUBMISSION');

    // 3. Upstream Gnani TTS timeout (504 VOICE_TIMEOUT)
    const timeoutVoiceApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        sttOptions: {
          apiKey: 'gnani-test-key',
          ttsTimeoutMs: 15,
          fetchFn: (_url, init) =>
            new Promise((_resolve, reject) => {
              init.signal.addEventListener('abort', () => {
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            }),
        },
      },
    });

    const timeoutSpeak = await request(timeoutVoiceApp)
      .post('/api/interview-trainer/voice/speak')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ text: 'Timeout check' });
    assert.equal(timeoutSpeak.status, 504);
    assert.equal(timeoutSpeak.body.error.code, 'VOICE_TIMEOUT');
  });

  it('streams raw 16kHz PCM audio to Gnani WebSocket wss://api.vachana.ai/stt/v3/stream with x-api-key-id header and commit frame', async () => {
    const buildTestWavBuffer = (durationSeconds = 0.25, sampleRate = 16000) => {
      const numSamples = Math.floor(sampleRate * durationSeconds);
      const dataSize = numSamples * 2;
      const buf = Buffer.alloc(44 + dataSize);
      buf.write('RIFF', 0, 4, 'ascii');
      buf.writeUInt32LE(36 + dataSize, 4);
      buf.write('WAVE', 8, 4, 'ascii');
      buf.write('fmt ', 12, 4, 'ascii');
      buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20);
      buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(sampleRate, 24);
      buf.writeUInt32LE(sampleRate * 2, 28);
      buf.writeUInt16LE(2, 32);
      buf.writeUInt16LE(16, 34);
      buf.write('data', 36, 4, 'ascii');
      buf.writeUInt32LE(dataSize, 40);
      return buf;
    };

    const capturedWs = { url: '', headers: null, binaryBytes: 0, controlFrames: [] };

    const streamApp = createApp({
      db,
      uploadDir,
      emailTransport,
      interviewTrainerOptions: {
        sttOptions: {
          apiKey: 'gnani-wss-secret',
          paceMs: 0,
          chunkSize: 1024,
          wsFactory: (url, opts) => {
            capturedWs.url = url;
            capturedWs.headers = opts.headers;
            const listeners = new Map();
            const emit = (type, payload) => {
              for (const fn of listeners.get(type) || []) fn(payload);
            };
            const socket = {
              readyState: 0,
              addEventListener(type, fn) {
                if (!listeners.has(type)) listeners.set(type, []);
                listeners.get(type).push(fn);
              },
              send(data) {
                if (typeof data === 'string') {
                  capturedWs.controlFrames.push(JSON.parse(data));
                  if (data.includes('"commit"')) {
                    queueMicrotask(() => {
                      emit('message', {
                        data: JSON.stringify({
                          type: 'transcript',
                          text: 'Streaming transcript verified cleanly.',
                          is_final: true,
                          detected_language_code: 'en-IN',
                        }),
                      });
                    });
                  }
                } else {
                  capturedWs.binaryBytes += data.length;
                }
              },
              close() {
                socket.readyState = 3;
              },
            };
            queueMicrotask(() => {
              socket.readyState = 1;
              emit('open', {});
              emit('message', {
                data: JSON.stringify({
                  type: 'connected',
                  request_id: 'ws_req_42',
                }),
              });
            });
            return socket;
          },
        },
      },
    });

    const wavBuf = buildTestWavBuffer(0.25, 16000); // 8000 PCM bytes
    const res = await request(streamApp)
      .post('/api/interview-trainer/voice/transcribe')
      .set('Authorization', `Bearer ${userA.token}`)
      .field('languageCode', 'en-IN')
      .attach('audio', wavBuf, { filename: 'stream.wav', contentType: 'audio/wav' });

    assert.equal(res.status, 200);
    assert.equal(res.body.transcript, 'Streaming transcript verified cleanly.');
    assert.equal(res.body.requestId, 'ws_req_42');
    assert.equal(capturedWs.url, 'wss://api.vachana.ai/stt/v3/stream');
    assert.equal(capturedWs.headers['x-api-key-id'], 'gnani-wss-secret');
    assert.equal(capturedWs.headers['x-sample-rate'], '16000');
    assert.equal(capturedWs.headers['x-model'], 'prisma-v3.0');
    assert.equal(capturedWs.headers.language_code, 'en-IN');
    assert.equal(capturedWs.binaryBytes, 8000); // exact PCM payload without 44-byte WAV header
    assert.deepEqual(capturedWs.controlFrames, [{ type: 'commit' }]);
    assert.ok(!JSON.stringify(res.body).includes('gnani-wss-secret'));
  });
});
