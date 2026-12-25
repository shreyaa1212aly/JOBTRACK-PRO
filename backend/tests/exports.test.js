import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createMockEmailTransport, registerAndVerifyUser } from './helpers/emailTestHelper.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-exports-12345';

const { initDatabase } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');
const { sanitizeCsvCell, escapeCsvField, toCsv } = await import('../src/utils/csv.js');

function parseBinaryPdf(res, callback) {
  const chunks = [];
  res.on('data', (chunk) => chunks.push(chunk));
  res.on('end', () => callback(null, Buffer.concat(chunks)));
}

let activeEmailTransport;

async function registerUser(app, email, name = 'Export Candidate', extra = {}) {
  return registerAndVerifyUser(app, activeEmailTransport, {
    name,
    email,
    password: 'StrongPassword123',
    ...extra,
  });
}

describe('Phase 6 CSV & PDF Exports API (/api/exports)', () => {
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

  it('requires authentication (401 UNAUTHORIZED) on all 6 CSV and PDF export endpoints', async () => {
    const endpoints = [
      '/api/exports/applications.csv',
      '/api/exports/applications.pdf',
      '/api/exports/interviews.csv',
      '/api/exports/interviews.pdf',
      '/api/exports/analytics.csv',
      '/api/exports/analytics.pdf',
    ];

    for (const endpoint of endpoints) {
      const res = await request(app).get(endpoint);
      assert.equal(res.status, 401, `Expected 401 on unauthenticated GET ${endpoint}`);
      assert.equal(res.body.error.code, 'UNAUTHORIZED');
    }
  });

  it('neutralizes CSV formula injection and properly quotes special RFC 4180 characters', async () => {
    assert.equal(sanitizeCsvCell(null), '');
    assert.equal(sanitizeCsvCell(undefined), '');
    assert.equal(sanitizeCsvCell('=CMD|\'/C calc\'!A0'), "'=CMD|'/C calc'!A0");
    assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
    assert.equal(sanitizeCsvCell('-2*3'), "'-2*3");
    assert.equal(sanitizeCsvCell('@SUM(1,1)'), "'@SUM(1,1)");
    assert.equal(sanitizeCsvCell('  =1'), "'  =1");
    assert.equal(sanitizeCsvCell('\t=1'), "'\t=1");
    assert.equal(sanitizeCsvCell('\r=1'), "'\r=1");
    assert.equal(escapeCsvField('Line 1\nLine "2", value'), '"Line 1\nLine ""2"", value"');

    const emptyCsv = toCsv([{ key: 'company', header: 'Company' }], []);
    assert.equal(emptyCsv, 'Company\r\n');

    const { token } = await registerUser(app, 'csv-safety@example.com', 'Safe Exporter');

    const dangerousApps = [
      {
        company: '=CMD|calc',
        role_title: '+1 Senior Engineer',
        status: 'Applied',
        applied_date: '2026-03-10',
        notes: '-2*3 check, "quoted"\nsecond line',
      },
      {
        company: '  =1+1',
        role_title: '@SUM(A1:A2)',
        status: 'Saved',
        notes: '\t=1 tabbed formula',
      },
    ];

    for (const payload of dangerousApps) {
      const created = await request(app)
        .post('/api/applications')
        .set('Authorization', `Bearer ${token}`)
        .send(payload);
      assert.equal(created.status, 201);
    }

    const csvRes = await request(app)
      .get('/api/exports/applications.csv')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /^text\/csv/i);
    assert.match(csvRes.headers['content-type'], /charset=utf-8/i);
    assert.match(
      csvRes.headers['content-disposition'],
      /^attachment; filename="jobtrack-applications-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(csvRes.headers['x-content-type-options'], 'nosniff');

    const wsCsv = toCsv(
      [
        { key: 'company', header: 'Company' },
        { key: 'notes', header: 'Notes' },
      ],
      [{ company: '  =1+1', notes: '\t=1 tabbed formula' }]
    );
    assert.equal(wsCsv, 'Company,Notes\r\n"\'  =1+1","\'\t=1 tabbed formula"\r\n');

    const text = csvRes.text;
    assert.ok(text.includes('\r\n'));
    assert.ok(text.includes('ID,Company,Role Title,Status,Applied Date'));
    assert.ok(text.includes("\"'=CMD|calc\""));
    assert.ok(text.includes("\"'+1 Senior Engineer\""));
    assert.ok(text.includes("\"'-2*3 check, \"\"quoted\"\"\nsecond line\""));
    assert.ok(text.includes("\"'=1+1\""));
    assert.ok(text.includes("\"'@SUM(A1:A2)\""));
    assert.ok(text.includes("\"'\t=1 tabbed formula\""));
  });

  it('exports filtered applications CSV and PDF with 400 validation errors on bad filters', async () => {
    const { token } = await registerUser(app, 'apps-export@example.com', 'Alice Apps', {
      timezone: 'America/New_York',
    });

    const app1 = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        company: 'Northwind_100% Corp',
        role_title: 'Staff Frontend Engineer',
        status: 'Interviewing',
        applied_date: '2026-03-05',
        work_mode: 'Remote',
        location: 'New York, NY',
        notes: 'Strong match',
      });
    assert.equal(app1.status, 201);

    const app2 = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        company: 'Contoso Ltd',
        role_title: 'Backend Engineer',
        status: 'Rejected',
        applied_date: '2026-02-01',
        work_mode: 'Hybrid',
      });
    assert.equal(app2.status, 201);

    const csvFiltered = await request(app)
      .get('/api/exports/applications.csv')
      .query({
        status: 'Interviewing',
        company: '100%',
        from_date: '2026-03-01',
        to_date: '2026-03-31',
      })
      .set('Authorization', `Bearer ${token}`);

    assert.equal(csvFiltered.status, 200);
    assert.ok(csvFiltered.text.includes('Northwind_100% Corp'));
    assert.ok(!csvFiltered.text.includes('Contoso Ltd'));

    const csvSearchFiltered = await request(app)
      .get('/api/exports/applications.csv')
      .query({ search: 'Strong match' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(csvSearchFiltered.status, 200);
    assert.ok(csvSearchFiltered.text.includes('Northwind_100% Corp'));
    assert.ok(!csvSearchFiltered.text.includes('Contoso Ltd'));

    const pdfRes = await request(app)
      .get('/api/exports/applications.pdf')
      .query({ status: 'Interviewing', from_date: '2026-03-01', to_date: '2026-03-31' })
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(parseBinaryPdf);

    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers['content-type'], 'application/pdf');
    assert.match(
      pdfRes.headers['content-disposition'],
      /^attachment; filename="jobtrack-applications-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(pdfRes.headers['x-content-type-options'], 'nosniff');
    assert.ok(Buffer.isBuffer(pdfRes.body));
    assert.equal(pdfRes.body.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(pdfRes.body.length > 500);

    // Date range & enum validation errors
    const badRangeCsv = await request(app)
      .get('/api/exports/applications.csv')
      .query({ from_date: '2026-04-10', to_date: '2026-04-01' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badRangeCsv.status, 400);
    assert.equal(badRangeCsv.body.error.code, 'VALIDATION_ERROR');

    const badDatePdf = await request(app)
      .get('/api/exports/applications.pdf')
      .query({ from_date: '2026-02-30' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badDatePdf.status, 400);
    assert.equal(badDatePdf.body.error.code, 'VALIDATION_ERROR');

    const badStatus = await request(app)
      .get('/api/exports/applications.csv')
      .query({ status: 'UnknownStage' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badStatus.status, 400);
    assert.equal(badStatus.body.error.code, 'VALIDATION_ERROR');
  });

  it('exports filtered interviews and analytics CSV/PDF reports and validates months/interview_type', async () => {
    const { token } = await registerUser(app, 'int-analytics-export@example.com', 'Bob Interviews');

    const appRes = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${token}`)
      .send({
        company: 'Acme Robotics',
        role_title: 'Systems Engineer',
        status: 'Interviewing',
        applied_date: '2026-03-01',
        work_mode: 'Onsite',
      });
    assert.equal(appRes.status, 201);
    const appId = appRes.body.application.id;

    const int1 = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${token}`)
      .send({
        application_id: appId,
        interview_type: 'technical',
        status: 'upcoming',
        scheduled_date: '2026-03-20',
        scheduled_time: '14:00',
        duration_minutes: 60,
        interviewer_name: 'Jordan Lee',
        prep_checklist: [
          { id: 'c1', label: 'System design', done: true },
          { id: 'c2', label: 'Questions', done: false },
        ],
        questions: '=WHY_THIS_FORMULA',
      });
    assert.equal(int1.status, 201);

    const int2 = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${token}`)
      .send({
        application_id: appId,
        interview_type: 'phone',
        status: 'completed',
        scheduled_date: '2026-02-15',
        scheduled_time: '10:30',
        duration_minutes: 30,
        interviewer_name: 'Samira Patel',
        feedback: '+Good rapport',
      });
    assert.equal(int2.status, 201);

    const intCsv = await request(app)
      .get('/api/exports/interviews.csv')
      .query({
        status: 'upcoming',
        interview_type: 'technical',
        from_date: '2026-03-01',
        to_date: '2026-03-31',
      })
      .set('Authorization', `Bearer ${token}`);

    assert.equal(intCsv.status, 200);
    assert.match(intCsv.headers['content-type'], /^text\/csv/i);
    assert.match(
      intCsv.headers['content-disposition'],
      /^attachment; filename="jobtrack-interviews-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(intCsv.headers['x-content-type-options'], 'nosniff');
    assert.ok(intCsv.text.includes('ID,Company,Role Title,Interview Type,Status,Scheduled Date'));
    assert.ok(intCsv.text.includes('Jordan Lee'));
    assert.ok(intCsv.text.includes('1/2 (System design, Questions)'));
    assert.ok(intCsv.text.includes("'=WHY_THIS_FORMULA"));
    assert.ok(!intCsv.text.includes('Samira Patel'));

    const intPdf = await request(app)
      .get('/api/exports/interviews.pdf')
      .query({ status: 'completed', interview_type: 'phone' })
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(parseBinaryPdf);

    assert.equal(intPdf.status, 200);
    assert.equal(intPdf.headers['content-type'], 'application/pdf');
    assert.match(
      intPdf.headers['content-disposition'],
      /^attachment; filename="jobtrack-interviews-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(intPdf.headers['x-content-type-options'], 'nosniff');
    assert.equal(intPdf.body.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(intPdf.body.length > 500);

    const analyticsCsv = await request(app)
      .get('/api/exports/analytics.csv')
      .query({ months: 12 })
      .set('Authorization', `Bearer ${token}`);

    assert.equal(analyticsCsv.status, 200);
    assert.match(analyticsCsv.headers['content-type'], /^text\/csv/i);
    assert.match(
      analyticsCsv.headers['content-disposition'],
      /^attachment; filename="jobtrack-analytics-\d{4}-\d{2}-\d{2}\.csv"$/
    );
    assert.equal(analyticsCsv.headers['x-content-type-options'], 'nosniff');
    assert.ok(analyticsCsv.text.includes('Section,Category,Metric / Period,Count / Value,Extra'));
    assert.ok(analyticsCsv.text.includes('Summary,Totals,Total Applications,1,'));
    assert.ok(analyticsCsv.text.includes('Status Distribution,Status,Interviewing,1,100%'));
    assert.ok(analyticsCsv.text.includes('Work Modes,Work Mode,Onsite,1,'));

    const analyticsPdf = await request(app)
      .get('/api/exports/analytics.pdf')
      .query({ months: 12 })
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(parseBinaryPdf);

    assert.equal(analyticsPdf.status, 200);
    assert.equal(analyticsPdf.headers['content-type'], 'application/pdf');
    assert.match(
      analyticsPdf.headers['content-disposition'],
      /^attachment; filename="jobtrack-analytics-report-\d{4}-\d{2}-\d{2}\.pdf"$/
    );
    assert.equal(analyticsPdf.headers['x-content-type-options'], 'nosniff');
    assert.equal(analyticsPdf.body.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(analyticsPdf.body.length > 500);

    // Invalid interview filter & out-of-range months
    const badIntRange = await request(app)
      .get('/api/exports/interviews.csv')
      .query({ from_date: '2026-05-02', to_date: '2026-05-01' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badIntRange.status, 400);
    assert.equal(badIntRange.body.error.code, 'VALIDATION_ERROR');

    const badIntType = await request(app)
      .get('/api/exports/interviews.pdf')
      .query({ interview_type: 'whiteboard' })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badIntType.status, 400);
    assert.equal(badIntType.body.error.code, 'VALIDATION_ERROR');

    const badMonths = await request(app)
      .get('/api/exports/analytics.csv')
      .query({ months: 25 })
      .set('Authorization', `Bearer ${token}`);
    assert.equal(badMonths.status, 400);
    assert.equal(badMonths.body.error.code, 'VALIDATION_ERROR');
  });

  it('handles empty datasets gracefully and enforces strict per-user isolation with zero credential leakage', async () => {
    const userA = await registerUser(app, 'usera-export@example.com', 'User Alpha');
    const userB = await registerUser(app, 'userb-export@example.com', 'User Beta');

    const appB = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        company: 'Secret Beta Org',
        role_title: 'Confidential Director',
        status: 'Offer',
        applied_date: '2026-03-11',
        notes: 'Beta private note',
      });
    assert.equal(appB.status, 201);

    const intB = await request(app)
      .post('/api/interviews')
      .set('Authorization', `Bearer ${userB.token}`)
      .send({
        application_id: appB.body.application.id,
        interview_type: 'final',
        status: 'upcoming',
        scheduled_date: '2026-03-22',
        scheduled_time: '16:00',
        interviewer_name: 'Beta Executive',
      });
    assert.equal(intB.status, 201);

    // User A has zero records -> header-only CSVs + valid empty-notice PDFs + zero User B leakage
    const emptyAppsCsv = await request(app)
      .get('/api/exports/applications.csv')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(emptyAppsCsv.status, 200);
    assert.equal(
      emptyAppsCsv.text,
      'ID,Company,Role Title,Status,Applied Date,Work Mode,Location,Salary Min,Salary Max,Source,Job URL,Notes,Created At,Updated At\r\n'
    );
    assert.ok(!emptyAppsCsv.text.includes('Secret Beta Org'));

    const emptyIntsCsv = await request(app)
      .get('/api/exports/interviews.csv')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(emptyIntsCsv.status, 200);
    assert.equal(
      emptyIntsCsv.text,
      'ID,Company,Role Title,Interview Type,Status,Scheduled Date,Scheduled Time,Duration (Min),Interviewer,Location / Link,Checklist Progress,Questions,Feedback,Notes\r\n'
    );
    assert.ok(!emptyIntsCsv.text.includes('Beta Executive'));

    const emptyAnalyticsCsv = await request(app)
      .get('/api/exports/analytics.csv')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(emptyAnalyticsCsv.status, 200);
    assert.ok(emptyAnalyticsCsv.text.includes('Summary,Totals,Total Applications,0,'));
    assert.ok(!emptyAnalyticsCsv.text.includes('Secret Beta Org'));

    const pdfEndpoints = [
      '/api/exports/applications.pdf',
      '/api/exports/interviews.pdf',
      '/api/exports/analytics.pdf',
    ];
    for (const endpoint of pdfEndpoints) {
      const emptyPdf = await request(app)
        .get(endpoint)
        .set('Authorization', `Bearer ${userA.token}`)
        .buffer(true)
        .parse(parseBinaryPdf);
      assert.equal(emptyPdf.status, 200, `Expected 200 for empty ${endpoint}`);
      assert.equal(emptyPdf.body.subarray(0, 5).toString('ascii'), '%PDF-');
      assert.ok(emptyPdf.body.length > 400);
    }

    // Also add one record for User A and verify exports never include password_hash or JWTs
    const appA = await request(app)
      .post('/api/applications')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({
        company: 'Alpha Systems',
        role_title: 'QA Engineer',
        status: 'Applied',
        applied_date: '2026-03-12',
      });
    assert.equal(appA.status, 201);

    const userRowA = db
      .prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(userA.user.id);
    assert.ok(userRowA?.password_hash);

    const alphaAppsCsv = await request(app)
      .get('/api/exports/applications.csv')
      .set('Authorization', `Bearer ${userA.token}`);
    assert.equal(alphaAppsCsv.status, 200);
    assert.ok(alphaAppsCsv.text.includes('Alpha Systems'));
    assert.ok(!alphaAppsCsv.text.includes('Secret Beta Org'));
    assert.ok(!alphaAppsCsv.text.includes(userRowA.password_hash));
    assert.ok(!alphaAppsCsv.text.includes(userA.token));

    const alphaAppsPdf = await request(app)
      .get('/api/exports/applications.pdf')
      .set('Authorization', `Bearer ${userA.token}`)
      .buffer(true)
      .parse(parseBinaryPdf);
    assert.equal(alphaAppsPdf.status, 200);
    assert.ok(!alphaAppsPdf.body.includes(Buffer.from(userRowA.password_hash)));
    assert.ok(!alphaAppsPdf.body.includes(Buffer.from(userA.token)));
  });
});
