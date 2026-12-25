import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { withTransaction } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { DEFAULT_TIMEZONE } from '../utils/timezone.js';
import { getEmailConfigurationStatus, sendVerificationEmail } from './emailService.js';

const BCRYPT_COST = 10;
const USER_SELECT_COLUMNS =
  'id, name, email, target_role, location, timezone, role, account_status, email_verified, email_verified_at, created_at, updated_at';

/**
 * Converts a node:sqlite null-prototype row into a plain object without password_hash.
 *
 * @param {Record<string, unknown> | null | undefined} row
 * @returns {object | null}
 */
export function sanitizeUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: Number(row.id),
    name: String(row.name),
    email: String(row.email),
    target_role: String(row.target_role ?? ''),
    location: String(row.location ?? ''),
    timezone: String(row.timezone || DEFAULT_TIMEZONE),
    role: String(row.role || 'candidate'),
    account_status: String(row.account_status || 'active'),
    email_verified: row.email_verified === true || Number(row.email_verified) === 1,
    email_verified_at: row.email_verified_at ?? null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtpCode(email, code) {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`${String(email).trim().toLowerCase()}:${String(code).trim()}`)
    .digest('hex');
}

function getLatestVerificationRecord(db, userId) {
  return db
    .prepare(
      `SELECT id, user_id, email, otp_hash, expires_at, consumed_at, attempts, created_at
       FROM email_verifications
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 1`
    )
    .get(userId);
}

function getRemainingCooldownSeconds(latestRecord, cooldownSeconds = env.emailVerificationCooldownSeconds) {
  if (!latestRecord || latestRecord.consumed_at) {
    return 0;
  }
  const createdMs = Date.parse(latestRecord.created_at);
  if (!Number.isFinite(createdMs)) {
    return 0;
  }
  const elapsedSeconds = (Date.now() - createdMs) / 1000;
  const remaining = Math.ceil(cooldownSeconds - elapsedSeconds);
  return remaining > 0 ? remaining : 0;
}

function assertEmailServiceConfigured({ transport } = {}) {
  const configStatus = getEmailConfigurationStatus({ transport });
  if (!configStatus.configured) {
    throw new AppError(
      503,
      'EMAIL_SERVICE_NOT_CONFIGURED',
      'Email verification is unavailable because SMTP email delivery is not configured on the server. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }
}

function cleanupFailedChallenge(db, { verificationId, userId, supersededIds = [] } = {}) {
  withTransaction(db, (conn) => {
    if (verificationId) {
      conn
        .prepare('DELETE FROM email_verifications WHERE id = ? AND consumed_at IS NULL')
        .run(verificationId);
    }

    if (!userId || !Array.isArray(supersededIds) || supersededIds.length === 0) {
      return;
    }

    const userRow = conn
      .prepare('SELECT id, email_verified FROM users WHERE id = ?')
      .get(userId);
    if (!userRow || Boolean(userRow.email_verified)) {
      return;
    }

    const activeRow = conn
      .prepare(
        'SELECT id FROM email_verifications WHERE user_id = ? AND consumed_at IS NULL LIMIT 1'
      )
      .get(userId);
    if (activeRow) {
      return;
    }

    const nowIso = new Date().toISOString();
    const placeholders = supersededIds.map(() => '?').join(', ');
    conn
      .prepare(
        `UPDATE email_verifications
         SET consumed_at = NULL
         WHERE user_id = ? AND id IN (${placeholders}) AND expires_at > ?`
      )
      .run(userId, ...supersededIds, nowIso);
  });
}

function cleanupFailedRegistration(db, userId) {
  if (!userId) {
    return { deleted: false };
  }
  return withTransaction(db, (conn) => {
    const existing = conn
      .prepare('SELECT id, email_verified FROM users WHERE id = ?')
      .get(userId);
    if (!existing || Boolean(existing.email_verified)) {
      return { deleted: false };
    }
    const result = conn
      .prepare('DELETE FROM users WHERE id = ? AND email_verified = 0')
      .run(userId);
    return { deleted: result.changes > 0 };
  });
}

/**
 * Persists a fresh OTP verification challenge synchronously inside an active SQLite
 * transaction without performing SMTP network I/O under the database write lock.
 */
function createVerificationChallenge(conn, user, { transport, enforceCooldown = false } = {}) {
  const cooldownSeconds = env.emailVerificationCooldownSeconds;
  const expiryMinutes = env.emailVerificationOtpExpiryMinutes;

  if (enforceCooldown) {
    const latest = getLatestVerificationRecord(conn, user.id);
    const remaining = getRemainingCooldownSeconds(latest, cooldownSeconds);
    if (remaining > 0) {
      throw new AppError(
        429,
        'VERIFICATION_COOLDOWN',
        `Please wait ${remaining} seconds before requesting another verification code.`,
        [{ field: 'email', retryAfterSeconds: remaining }]
      );
    }
  }

  assertEmailServiceConfigured({ transport });

  const code = generateOtpCode();
  const otpHash = hashOtpCode(user.email, code);
  const nowIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + expiryMinutes * 60_000).toISOString();

  const supersededRows = conn
    .prepare(
      'SELECT id FROM email_verifications WHERE user_id = ? AND consumed_at IS NULL'
    )
    .all(user.id);
  const supersededIds = supersededRows.map((row) => Number(row.id));

  if (supersededIds.length > 0) {
    conn
      .prepare(
        `UPDATE email_verifications
         SET consumed_at = ?
         WHERE user_id = ? AND consumed_at IS NULL`
      )
      .run(nowIso, user.id);
  }

  const insertResult = conn
    .prepare(
      `INSERT INTO email_verifications (user_id, email, otp_hash, expires_at, attempts, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    )
    .run(user.id, user.email, otpHash, expiresAtIso, nowIso);

  return {
    verificationId: Number(insertResult.lastInsertRowid),
    supersededIds,
    code,
    expiresInMinutes: expiryMinutes,
    resendCooldownSeconds: cooldownSeconds,
  };
}

/**
 * Signs an HS256 JWT for the given user.
 *
 * @param {{ id: number, email: string }} user
 * @returns {string}
 */
export function signToken(user) {
  if (!user || user.email_verified !== true) {
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Email verification is required before issuing an authentication token.'
    );
  }
  const tokenVersion = Number(user?.token_version);
  return jwt.sign(
    {
      sub: Number(user.id),
      email: String(user.email),
      tv: Number.isInteger(tokenVersion) && tokenVersion >= 1 ? tokenVersion : 1,
    },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwtExpiresIn,
    }
  );
}

/**
 * Registers a new unverified user account, persists a verification OTP inside a
 * short synchronous SQLite transaction, and dispatches SMTP delivery outside the lock.
 * Never issues a session token until verified.
 */
export async function registerUser(
  db,
  { name, email, password, target_role = '', location = '', timezone = DEFAULT_TIMEZONE },
  { transport } = {}
) {
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email);

  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists');
  }

  assertEmailServiceConfigured({ transport });

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  const { user, challenge } = withTransaction(db, (conn) => {
    let insertResult;
    try {
      insertResult = conn
        .prepare(
          `INSERT INTO users (
             name, email, password_hash, target_role, location, timezone,
             role, account_status, email_verified, email_verified_at
           )
           VALUES (?, ?, ?, ?, ?, ?, 'candidate', 'active', 0, NULL)`
        )
        .run(name, email, passwordHash, target_role, location, timezone);
    } catch (err) {
      if (err?.message?.includes('UNIQUE') || err?.errstr?.includes('UNIQUE')) {
        throw new AppError(409, 'CONFLICT', 'An account with this email already exists');
      }
      throw err;
    }

    const createdRow = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE id = ?`)
      .get(insertResult.lastInsertRowid);

    const createdUser = sanitizeUser(createdRow);
    const createdChallenge = createVerificationChallenge(conn, createdUser, { transport });

    return {
      user: createdUser,
      challenge: createdChallenge,
    };
  });

  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      code: challenge.code,
      expiresInMinutes: challenge.expiresInMinutes,
      transport,
    });
  } catch (err) {
    cleanupFailedRegistration(db, user.id);
    throw err;
  }

  return {
    requiresVerification: true,
    emailSent: true,
    message: `Account created. Enter the 6-digit verification code sent to ${user.email}.`,
    expiresInMinutes: challenge.expiresInMinutes,
    resendCooldownSeconds: challenge.resendCooldownSeconds,
    user,
  };
}

/**
 * Authenticates an existing user by email and password.
 * Unverified accounts are blocked from signing in and routed to email verification.
 */
export async function loginUser(db, { email, password }, { transport } = {}) {
  const row = db
    .prepare(`SELECT ${USER_SELECT_COLUMNS}, password_hash FROM users WHERE email = ?`)
    .get(email);

  if (!row) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(password, String(row.password_hash));
  if (!isPasswordValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  if (String(row.account_status || 'active') !== 'active') {
    throw new AppError(
      403,
      'ACCOUNT_SUSPENDED',
      'Your account has been suspended. Contact an administrator.'
    );
  }

  const authState = withTransaction(db, (conn) => {
    const freshRow = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS}, token_version FROM users WHERE id = ?`)
      .get(row.id);

    if (!freshRow) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
    }

    if (String(freshRow.account_status || 'active') !== 'active') {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended. Contact an administrator.'
      );
    }

    const freshUser = sanitizeUser(freshRow);
    if (freshUser.email_verified === true) {
      return {
        verified: true,
        user: freshUser,
        tokenVersion: Number(freshRow.token_version ?? 1),
      };
    }

    const latest = getLatestVerificationRecord(conn, freshUser.id);
    const isLatestUnexpired =
      latest && !latest.consumed_at && Date.parse(latest.expires_at) > Date.now();
    const cooldownRemaining = isLatestUnexpired
      ? getRemainingCooldownSeconds(latest, env.emailVerificationCooldownSeconds)
      : 0;

    if (cooldownRemaining > 0) {
      return {
        verified: false,
        user: freshUser,
        cooldownActive: true,
        cooldownRemaining,
      };
    }

    return {
      verified: false,
      user: freshUser,
      cooldownActive: false,
    };
  });

  if (authState.verified) {
    const token = signToken({
      ...authState.user,
      token_version: authState.tokenVersion,
    });
    return { user: authState.user, token };
  }

  const user = authState.user;

  if (authState.cooldownActive) {
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before signing in. Enter the verification code sent to your email.',
      [
        {
          field: 'email',
          email: user.email,
          requiresVerification: true,
          verificationSent: false,
          cooldownActive: true,
          retryAfterSeconds: authState.cooldownRemaining,
          resendCooldownSeconds: env.emailVerificationCooldownSeconds,
        },
      ]
    );
  }

  try {
    const challenge = withTransaction(db, (conn) => {
      const latest = getLatestVerificationRecord(conn, user.id);
      const isLatestUnexpired =
        latest && !latest.consumed_at && Date.parse(latest.expires_at) > Date.now();
      const cooldownRemaining = isLatestUnexpired
        ? getRemainingCooldownSeconds(latest, env.emailVerificationCooldownSeconds)
        : 0;

      if (cooldownRemaining > 0) {
        return { cooldownRemaining };
      }

      return createVerificationChallenge(conn, user, { transport });
    });

    if (challenge.cooldownRemaining) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your email address before signing in. Enter the verification code sent to your email.',
        [
          {
            field: 'email',
            email: user.email,
            requiresVerification: true,
            verificationSent: false,
            cooldownActive: true,
            retryAfterSeconds: challenge.cooldownRemaining,
            resendCooldownSeconds: env.emailVerificationCooldownSeconds,
          },
        ]
      );
    }

    try {
      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        code: challenge.code,
        expiresInMinutes: challenge.expiresInMinutes,
        transport,
      });
    } catch (sendErr) {
      cleanupFailedChallenge(db, {
        verificationId: challenge.verificationId,
        userId: user.id,
        supersededIds: challenge.supersededIds,
      });
      throw sendErr;
    }

    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      `Please verify your email address before signing in. A verification code has been sent to ${user.email}.`,
      [
        {
          field: 'email',
          email: user.email,
          requiresVerification: true,
          verificationSent: true,
          cooldownActive: false,
          expiresInMinutes: challenge.expiresInMinutes,
          resendCooldownSeconds: challenge.resendCooldownSeconds,
        },
      ]
    );
  } catch (err) {
    if (err instanceof AppError && err.code === 'EMAIL_NOT_VERIFIED') {
      throw err;
    }
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before signing in.',
      [
        {
          field: 'email',
          email: user.email,
          requiresVerification: true,
          verificationSent: false,
          deliveryErrorCode: err?.code || 'EMAIL_DELIVERY_FAILED',
          deliveryError:
            err?.message || 'Unable to send verification email right now.',
        },
      ]
    );
  }
}

/**
 * Verifies a 6-digit OTP code atomically inside a SQLite transaction,
 * marks the user's email as verified, and issues a session JWT.
 */
export function verifyEmailCode(db, { email, code }) {
  const maxAttempts = env.emailVerificationMaxAttempts;

  const outcome = withTransaction(db, (conn) => {
    const row = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE email = ?`)
      .get(email);

    if (!row) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_CODE',
        message: 'Invalid email or verification code',
      };
    }

    if (String(row.account_status || 'active') !== 'active') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Contact an administrator.',
      };
    }

    const user = sanitizeUser(row);
    if (user.email_verified) {
      return {
        ok: false,
        status: 400,
        code: 'ALREADY_VERIFIED',
        message: 'This email address is already verified. Please sign in.',
      };
    }

    const record = conn
      .prepare(
        `SELECT id, user_id, email, otp_hash, expires_at, consumed_at, attempts, created_at
         FROM email_verifications
         WHERE user_id = ? AND consumed_at IS NULL
         ORDER BY id DESC
         LIMIT 1`
      )
      .get(user.id);

    if (!record) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_CODE',
        message: 'No active verification code found. Please request a new verification code.',
      };
    }

    if (Number(record.attempts) >= maxAttempts) {
      return {
        ok: false,
        status: 429,
        code: 'VERIFICATION_ATTEMPTS_EXCEEDED',
        message: 'Too many invalid verification attempts. Please request a new verification code.',
      };
    }

    const expiresMs = Date.parse(record.expires_at);
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
      return {
        ok: false,
        status: 410,
        code: 'VERIFICATION_CODE_EXPIRED',
        message: 'This verification code has expired. Please request a new code.',
      };
    }

    const expectedBuf = Buffer.from(String(record.otp_hash), 'hex');
    const candidateBuf = Buffer.from(hashOtpCode(user.email, code), 'hex');
    const isMatch =
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf);

    if (!isMatch) {
      const nextAttempts = Number(record.attempts) + 1;
      conn
        .prepare('UPDATE email_verifications SET attempts = ? WHERE id = ? AND consumed_at IS NULL')
        .run(nextAttempts, record.id);
      const remainingAttempts = Math.max(0, maxAttempts - nextAttempts);
      return {
        ok: false,
        status: 400,
        code: 'INVALID_VERIFICATION_CODE',
        message:
          remainingAttempts > 0
            ? `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
            : 'Invalid verification code. Please request a new verification code.',
        details: [{ field: 'code', remainingAttempts }],
      };
    }

    const nowIso = new Date().toISOString();
    const consumeRes = conn
      .prepare(
        `UPDATE email_verifications
         SET consumed_at = ?
         WHERE id = ? AND consumed_at IS NULL`
      )
      .run(nowIso, record.id);

    if (consumeRes.changes !== 1) {
      return {
        ok: false,
        status: 400,
        code: 'ALREADY_VERIFIED',
        message: 'This verification code has already been used.',
      };
    }

    conn
      .prepare(
        `UPDATE email_verifications
         SET consumed_at = ?
         WHERE user_id = ? AND consumed_at IS NULL`
      )
      .run(nowIso, user.id);

    conn
      .prepare(
        `UPDATE users
         SET email_verified = 1,
             email_verified_at = COALESCE(email_verified_at, ?),
             updated_at = ?
         WHERE id = ?`
      )
      .run(nowIso, nowIso, user.id);

    const updatedRow = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS}, token_version FROM users WHERE id = ?`)
      .get(user.id);
    return {
      ok: true,
      user: sanitizeUser(updatedRow),
      tokenVersion: Number(updatedRow.token_version ?? 1),
    };
  });

  if (!outcome.ok) {
    throw new AppError(outcome.status, outcome.code, outcome.message, outcome.details || []);
  }

  const token = signToken({
    ...outcome.user,
    token_version: outcome.tokenVersion,
  });

  return {
    message: 'Email verified successfully.',
    token,
    user: outcome.user,
  };
}

/**
 * Generates and emails a fresh 6-digit verification code, enforcing resend cooldowns atomically.
 */
export async function resendVerificationCode(db, { email }, { transport } = {}) {
  const { user, challenge } = withTransaction(db, (conn) => {
    const row = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE email = ?`)
      .get(email);

    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'No account found for this email address');
    }

    if (String(row.account_status || 'active') !== 'active') {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended. Contact an administrator.'
      );
    }

    const sanitized = sanitizeUser(row);
    if (sanitized.email_verified) {
      throw new AppError(
        400,
        'ALREADY_VERIFIED',
        'This email address is already verified. You can sign in.'
      );
    }

    return {
      user: sanitized,
      challenge: createVerificationChallenge(conn, sanitized, {
        transport,
        enforceCooldown: true,
      }),
    };
  });

  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      code: challenge.code,
      expiresInMinutes: challenge.expiresInMinutes,
      transport,
    });
  } catch (err) {
    cleanupFailedChallenge(db, {
      verificationId: challenge.verificationId,
      userId: user.id,
      supersededIds: challenge.supersededIds,
    });
    throw err;
  }

  return {
    emailSent: true,
    message: `A new verification code has been sent to ${user.email}.`,
    expiresInMinutes: challenge.expiresInMinutes,
    resendCooldownSeconds: challenge.resendCooldownSeconds,
  };
}

/**
 * Loads a sanitized user record by primary key ID.
 */
export function getUserById(db, userId) {
  const row = db
    .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE id = ?`)
    .get(userId);

  return sanitizeUser(row);
}

/**
 * Loads a sanitized user record alongside its internal monotonic token_version for JWT checks.
 */
export function getUserAuthRecord(db, userId) {
  const row = db
    .prepare(`SELECT ${USER_SELECT_COLUMNS}, token_version FROM users WHERE id = ?`)
    .get(userId);

  if (!row) {
    return null;
  }

  return {
    user: sanitizeUser(row),
    tokenVersion: Number(row.token_version ?? 1),
  };
}

/**
 * Invalidates active JWT sessions for the user by incrementing token_version.
 */
export function logoutUser(db, userId) {
  const result = db
    .prepare(
      `UPDATE users
       SET token_version = token_version + 1,
           updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    )
    .run(userId);

  if (result.changes === 0) {
    throw new AppError(401, 'UNAUTHORIZED', 'User account no longer exists');
  }

  return { message: 'Logged out successfully' };
}

/**
 * Updates allowed profile fields for the authenticated user.
 */
export function updateProfile(db, userId, updates) {
  const assignments = [];
  const params = [];

  if (updates.name !== undefined) {
    assignments.push('name = ?');
    params.push(updates.name);
  }
  if (updates.target_role !== undefined) {
    assignments.push('target_role = ?');
    params.push(updates.target_role);
  }
  if (updates.location !== undefined) {
    assignments.push('location = ?');
    params.push(updates.location);
  }
  if (updates.timezone !== undefined) {
    assignments.push('timezone = ?');
    params.push(updates.timezone);
  }

  if (assignments.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'No valid profile fields provided');
  }

  assignments.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
  params.push(userId);

  const result = db
    .prepare(`UPDATE users SET ${assignments.join(', ')} WHERE id = ?`)
    .run(...params);

  if (result.changes === 0) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  return getUserById(db, userId);
}

/**
 * Verifies the user's current password and updates it to a newly hashed password.
 */
export async function changePassword(db, userId, { current_password, new_password }) {
  const row = db
    .prepare('SELECT id, password_hash FROM users WHERE id = ?')
    .get(userId);

  if (!row) {
    throw new AppError(401, 'UNAUTHORIZED', 'User account not found');
  }

  const isCurrentValid = await bcrypt.compare(current_password, String(row.password_hash));
  if (!isCurrentValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Current password is incorrect');
  }

  const newHash = await bcrypt.hash(new_password, BCRYPT_COST);

  const updated = withTransaction(db, (conn) => {
    const result = conn
      .prepare(
        `UPDATE users
         SET password_hash = ?,
             token_version = token_version + 1,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      )
      .run(newHash, userId);

    if (result.changes === 0) {
      throw new AppError(401, 'UNAUTHORIZED', 'User account not found');
    }

    const updatedRow = conn
      .prepare(`SELECT ${USER_SELECT_COLUMNS}, token_version FROM users WHERE id = ?`)
      .get(userId);

    return {
      user: sanitizeUser(updatedRow),
      tokenVersion: Number(updatedRow.token_version ?? 1),
    };
  });

  const rotatedToken = signToken({
    ...updated.user,
    token_version: updated.tokenVersion,
  });

  return {
    message: 'Password updated successfully',
    token: rotatedToken,
    user: updated.user,
  };
}
