import assert from 'node:assert/strict';
import request from 'supertest';

export function createMockEmailTransport() {
  const sentEmails = [];
  return {
    sentEmails,
    async sendMail(mailOptions) {
      const text = String(mailOptions?.text || '');
      const match = /\b(\d{6})\b/.exec(text);
      sentEmails.push({
        to: mailOptions?.to,
        subject: mailOptions?.subject,
        text,
        code: match ? match[1] : null,
      });
      return { messageId: `mock-msg-${sentEmails.length}` };
    },
    getLatestCode(email) {
      const target = String(email || '').trim().toLowerCase();
      for (let i = sentEmails.length - 1; i >= 0; i -= 1) {
        if (String(sentEmails[i].to || '').trim().toLowerCase() === target && sentEmails[i].code) {
          return sentEmails[i].code;
        }
      }
      return null;
    },
  };
}

export async function registerAndVerifyUser(app, emailTransport, payload) {
  const regRes = await request(app).post('/api/auth/register').send(payload);
  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.requiresVerification, true);
  assert.equal(regRes.body.token, undefined);

  const code = emailTransport.getLatestCode(payload.email);
  assert.ok(code, `Expected verification OTP email for ${payload.email}`);

  const verifyRes = await request(app).post('/api/auth/verify-email').send({
    email: payload.email,
    code,
  });
  assert.equal(verifyRes.status, 200);
  assert.ok(verifyRes.body.token);
  assert.equal(verifyRes.body.user.email_verified, true);

  return {
    user: verifyRes.body.user,
    token: verifyRes.body.token,
    code,
  };
}
