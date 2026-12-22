import { AppError } from './errorHandler.js';

/**
 * Verifies that the authenticated user holds the 'admin' role.
 */
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError(403, 'FORBIDDEN', 'Administrator access required'));
  }
  return next();
}
