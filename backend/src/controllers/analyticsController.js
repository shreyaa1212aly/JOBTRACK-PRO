import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  getAnalyticsSummary,
  getAnalyticsDistribution,
  getAnalyticsTrends,
} from '../services/analyticsService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

export function getSummary(req, res, next) {
  try {
    const db = resolveDb(req);
    const summary = getAnalyticsSummary(db, req.user.id);
    return res.status(200).json({ summary });
  } catch (err) {
    return next(err);
  }
}

export function getDistribution(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = getAnalyticsDistribution(db, req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function getTrends(req, res, next) {
  try {
    const db = resolveDb(req);
    const months = req.validatedQuery?.months ?? 6;
    const result = getAnalyticsTrends(db, req.user.id, months);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
