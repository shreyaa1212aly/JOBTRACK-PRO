import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import { getUserAuthRecord } from '../services/authService.js';
import { AppError } from './errorHandler.js';

/**
 * Verifies the Bearer JWT and attaches the authenticated user record to req.user.
 */
export function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      return next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is required'));
    }

    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (!match) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid authorization header format'));
    }

    const token = match[1];
    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    } catch {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token'));
    }

    const userId = Number(payload?.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token payload'));
    }

    const db = req.app?.locals?.db || getDb(env.dbPath);
    const authRecord = getUserAuthRecord(db, userId);

    if (!authRecord) {
      return next(new AppError(401, 'UNAUTHORIZED', 'User account no longer exists'));
    }

    const tokenVersion = Number(payload?.tv);
    if (!Number.isInteger(tokenVersion) || tokenVersion < 1 || tokenVersion !== authRecord.tokenVersion) {
      return next(
        new AppError(401, 'UNAUTHORIZED', 'Session has expired or been logged out. Please sign in again.')
      );
    }

    const user = authRecord.user;

    if (user.account_status !== 'active') {
      return next(
        new AppError(
          403,
          'ACCOUNT_SUSPENDED',
          'Your account has been suspended. Contact an administrator.'
        )
      );
    }

    if (user.email_verified !== true) {
      return next(
        new AppError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Email verification is required before accessing this resource.',
          [{ field: 'email', email: user.email, requiresVerification: true }]
        )
      );
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}
