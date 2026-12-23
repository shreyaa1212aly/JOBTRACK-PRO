import { AppError } from './errorHandler.js';

/**
 * Creates an in-memory sliding-window rate limiter middleware keyed per authenticated user.
 *
 * @param {object} [options]
 * @param {number} [options.windowMs=60000]
 * @param {number} [options.maxRequests=15]
 * @param {(req: import('express').Request) => string} [options.keyGenerator]
 * @param {string} [options.message]
 */
export function createRateLimiter({
  windowMs = 60_000,
  maxRequests = 15,
  keyGenerator = (req) => (req.user?.id ? `user:${req.user.id}` : `ip:${req.ip || 'unknown'}`),
  message = 'Too many AI Copilot requests. Please wait before trying again.',
} = {}) {
  const safeWindowMs = Number.isInteger(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const safeMax = Number.isInteger(maxRequests) && maxRequests > 0 ? maxRequests : 15;
  const hitsByKey = new Map();

  function pruneExpired(now) {
    if (hitsByKey.size < 500) {
      return;
    }
    const cutoff = now - safeWindowMs;
    for (const [entryKey, timestamps] of hitsByKey.entries()) {
      if (!timestamps.length || timestamps[timestamps.length - 1] <= cutoff) {
        hitsByKey.delete(entryKey);
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const cutoff = now - safeWindowMs;
    const key = String(keyGenerator(req));

    pruneExpired(now);

    const existing = hitsByKey.get(key) || [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= safeMax) {
      const oldestActive = active[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldestActive + safeWindowMs - now) / 1000));
      res.set('Retry-After', String(retryAfterSec));
      res.set('X-RateLimit-Limit', String(safeMax));
      res.set('X-RateLimit-Remaining', '0');
      res.set('X-RateLimit-Reset', String(Math.ceil((oldestActive + safeWindowMs) / 1000)));
      hitsByKey.set(key, active);
      return next(new AppError(429, 'RATE_LIMITED', message));
    }

    active.push(now);
    hitsByKey.set(key, active);

    const remaining = Math.max(0, safeMax - active.length);
    const resetUnix = Math.ceil((active[0] + safeWindowMs) / 1000);
    res.set('X-RateLimit-Limit', String(safeMax));
    res.set('X-RateLimit-Remaining', String(remaining));
    res.set('X-RateLimit-Reset', String(resetUnix));

    return next();
  };
}
