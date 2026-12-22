import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { DEFAULT_TIMEZONE } from '../utils/timezone.js';

const BCRYPT_COST = 10;
const USER_SELECT_COLUMNS =
  'id, name, email, target_role, location, timezone, role, account_status, created_at, updated_at';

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
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

/**
 * Signs an HS256 JWT for the given user.
 *
 * @param {{ id: number, email: string }} user
 * @returns {string}
 */
export function signToken(user) {
  return jwt.sign(
    {
      sub: Number(user.id),
      email: String(user.email),
    },
    env.jwtSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwtExpiresIn,
    }
  );
}

/**
 * Registers a new user account and returns the sanitized user plus JWT.
 */
export async function registerUser(
  db,
  { name, email, password, target_role = '', location = '', timezone = DEFAULT_TIMEZONE }
) {
  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email);

  if (existing) {
    throw new AppError(409, 'CONFLICT', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

  let insertResult;
  try {
    insertResult = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, target_role, location, timezone, role, account_status)
         VALUES (?, ?, ?, ?, ?, ?, 'candidate', 'active')`
      )
      .run(name, email, passwordHash, target_role, location, timezone);
  } catch (err) {
    if (err?.message?.includes('UNIQUE') || err?.errstr?.includes('UNIQUE')) {
      throw new AppError(409, 'CONFLICT', 'An account with this email already exists');
    }
    throw err;
  }

  const createdRow = db
    .prepare(`SELECT ${USER_SELECT_COLUMNS} FROM users WHERE id = ?`)
    .get(insertResult.lastInsertRowid);

  const user = sanitizeUser(createdRow);
  const token = signToken(user);

  return { user, token };
}

/**
 * Authenticates an existing user by email and password.
 */
export async function loginUser(db, { email, password }) {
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

  const user = sanitizeUser(row);
  const token = signToken(user);

  return { user, token };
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

  db.prepare(
    `UPDATE users
     SET password_hash = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?`
  ).run(newHash, userId);

  return { message: 'Password updated successfully' };
}
