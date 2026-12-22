import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  exportApplicationsCsv,
  exportApplicationsPdf,
  exportInterviewsCsv,
  exportInterviewsPdf,
  exportAnalyticsCsv,
  exportAnalyticsPdf,
} from '../services/exportService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function sendCsvResponse(res, { content, filename, mimeType }) {
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(Buffer.from(content, 'utf8'));
}

function sendPdfResponse(res, { buffer, filename, mimeType }) {
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(buffer);
}

export function exportApplicationsCsvHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = exportApplicationsCsv(db, req.user, req.validatedQuery ?? {});
    return sendCsvResponse(res, result);
  } catch (err) {
    return next(err);
  }
}

export async function exportApplicationsPdfHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = await exportApplicationsPdf(db, req.user, req.validatedQuery ?? {});
    return sendPdfResponse(res, result);
  } catch (err) {
    return next(err);
  }
}

export function exportInterviewsCsvHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = exportInterviewsCsv(db, req.user, req.validatedQuery ?? {});
    return sendCsvResponse(res, result);
  } catch (err) {
    return next(err);
  }
}

export async function exportInterviewsPdfHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = await exportInterviewsPdf(db, req.user, req.validatedQuery ?? {});
    return sendPdfResponse(res, result);
  } catch (err) {
    return next(err);
  }
}

export function exportAnalyticsCsvHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = exportAnalyticsCsv(db, req.user, req.validatedQuery ?? {});
    return sendCsvResponse(res, result);
  } catch (err) {
    return next(err);
  }
}

export async function exportAnalyticsPdfHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = await exportAnalyticsPdf(db, req.user, req.validatedQuery ?? {});
    return sendPdfResponse(res, result);
  } catch (err) {
    return next(err);
  }
}
