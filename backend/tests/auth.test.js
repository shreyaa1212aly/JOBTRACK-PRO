import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-jwt-secret-key-for-qa-suite-12345';

const { initDatabase } = await import('../src/db/migrate.js');
const { createApp } = await import('../src/app.js');

describe('Auth & Health API (/api/health, /api/auth)', () => {
  let db;
  let app;

  beforeEach(() => {
    db = initDatabase(':memory:');
    app = createApp({ db });
  });

  afterEach(() => {
    if (db && db.isOpen) {
      db.close();
    }
  });

  it('GET /api/health returns connected status and timestamp', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'connected');
    assert.ok(typeof res.body.timestamp === 'string');
  });

  it('unknown API route returns 404 in standard error format', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(typeof res.body.error.message === 'string');
    assert.ok(Array.isArray(res.body.error.details));
  });

  it('registers a new user, normalizes email, never exposes password_hash, and blocks duplicates', async () => {
    const registerRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Rivera',
      email: 'Alex.Rivera@Example.com',
      password: 'StrongPassword123',
      target_role: 'Full-Stack Engineer',
      location: 'Seattle, WA',
    });

    assert.equal(registerRes.status, 201);
    assert.ok(registerRes.body.token);
    assert.equal(registerRes.body.user.email, 'alex.rivera@example.com');
    assert.equal(registerRes.body.user.name, 'Alex Rivera');
    assert.equal(registerRes.body.user.target_role, 'Full-Stack Engineer');
    assert.equal(registerRes.body.user.location, 'Seattle, WA');
    assert.equal(registerRes.body.user.password_hash, undefined);

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Duplicate',
      email: 'alex.rivera@example.com',
      password: 'AnotherPassword123',
    });

    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'CONFLICT');
  });

  it('returns 400 VALIDATION_ERROR with field details for invalid registration data', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: 'short',
    });

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(Array.isArray(res.body.error.details));
    const fields = res.body.error.details.map((d) => d.field);
    assert.ok(fields.includes('name'));
    assert.ok(fields.includes('email'));
    assert.ok(fields.includes('password'));
  });

  it('logs in with valid credentials and rejects wrong password or unknown email', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Jordan Lee',
      email: 'jordan@example.com',
      password: 'ValidPassword123',
    });

    const badPass = await request(app).post('/api/auth/login').send({
      email: 'jordan@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badPass.status, 401);
    assert.equal(badPass.body.error.code, 'UNAUTHORIZED');

    const unknownEmail = await request(app).post('/api/auth/login').send({
      email: 'missing@example.com',
      password: 'ValidPassword123',
    });
    assert.equal(unknownEmail.status, 401);
    assert.equal(unknownEmail.body.error.code, 'UNAUTHORIZED');

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'JORDAN@example.com',
      password: 'ValidPassword123',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.email, 'jordan@example.com');
    assert.equal(loginRes.body.user.password_hash, undefined);
  });

  it('protects /api/auth/me and returns current user for valid Bearer token', async () => {
    const noToken = await request(app).get('/api/auth/me');
    assert.equal(noToken.status, 401);
    assert.equal(noToken.body.error.code, 'UNAUTHORIZED');

    const badHeader = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Token abc');
    assert.equal(badHeader.status, 401);

    const invalidJwt = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    assert.equal(invalidJwt.status, 401);

    const reg = await request(app).post('/api/auth/register').send({
      name: 'Taylor Kim',
      email: 'taylor@example.com',
      password: 'Password123!',
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.token}`);

    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.id, reg.body.user.id);
    assert.equal(meRes.body.user.email, 'taylor@example.com');
    assert.equal(meRes.body.user.password_hash, undefined);
  });

  it('updates profile fields and validates empty profile payloads', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Morgan Cho',
      email: 'morgan@example.com',
      password: 'Password123!',
    });
    const token = reg.body.token;

    const emptyUpdate = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    assert.equal(emptyUpdate.status, 400);
    assert.equal(emptyUpdate.body.error.code, 'VALIDATION_ERROR');

    const updated = await request(app)
      .patch('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Morgan P. Cho',
        target_role: 'Staff Backend Engineer',
        location: 'Austin, TX',
      });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.user.name, 'Morgan P. Cho');
    assert.equal(updated.body.user.target_role, 'Staff Backend Engineer');
    assert.equal(updated.body.user.location, 'Austin, TX');
    assert.equal(updated.body.user.password_hash, undefined);

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.target_role, 'Staff Backend Engineer');
  });

  it('changes password, enforces current password verification, and supports logout', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Casey Patel',
      email: 'casey@example.com',
      password: 'OldPassword123',
    });
    const token = reg.body.token;

    const wrongCurrent = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'WrongPassword123',
        new_password: 'NewPassword456',
      });
    assert.equal(wrongCurrent.status, 401);
    assert.equal(wrongCurrent.body.error.code, 'UNAUTHORIZED');

    const weakNew = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'OldPassword123',
        new_password: 'short',
      });
    assert.equal(weakNew.status, 400);
    assert.equal(weakNew.body.error.code, 'VALIDATION_ERROR');

    const changed = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        current_password: 'OldPassword123',
        new_password: 'NewPassword456',
      });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.message, 'Password updated successfully');

    const oldLogin = await request(app).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: 'OldPassword123',
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'casey@example.com',
      password: 'NewPassword456',
    });
    assert.equal(newLogin.status, 200);
    assert.ok(newLogin.body.token);

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${newLogin.body.token}`);
    assert.equal(logoutRes.status, 200);
    assert.equal(logoutRes.body.message, 'Logged out successfully');
  });

  it('normalizes trailing slashes in CORS_ORIGIN, exposes Content-Disposition, and blocks wildcard with credentials', async () => {
    const multiOriginApp = createApp({
      db,
      corsOrigin: 'https://job-track-pro.vercel.app/, https://preview.vercel.app',
    });

    const allowedRes = await request(multiOriginApp)
      .get('/api/health')
      .set('Origin', 'https://job-track-pro.vercel.app');
    assert.equal(allowedRes.status, 200);
    assert.equal(
      allowedRes.headers['access-control-allow-origin'],
      'https://job-track-pro.vercel.app'
    );
    assert.equal(allowedRes.headers['access-control-allow-credentials'], 'true');
    assert.equal(allowedRes.headers['access-control-expose-headers'], 'Content-Disposition');

    const disallowedRes = await request(multiOriginApp)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    assert.equal(disallowedRes.status, 200);
    assert.equal(disallowedRes.headers['access-control-allow-origin'], undefined);

    const wildcardApp = createApp({ db, corsOrigin: '*' });
    const wildcardRes = await request(wildcardApp)
      .get('/api/health')
      .set('Origin', 'https://any.example.com');
    assert.equal(wildcardRes.status, 200);
    assert.equal(wildcardRes.headers['access-control-allow-origin'], undefined);
  });
});

