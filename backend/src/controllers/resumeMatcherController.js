import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  analyzeResumeJobMatch,
  deleteResumeMatchAnalysis,
  getResumeMatchAnalysis,
  getResumeMatcherStatus,
  listResumeMatchAnalyses,
} from '../services/resumeMatcherService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function resolveUploadDir(req) {
  return req.app.locals.uploadDir || env.uploadDir;
}

function resolveMatcherOptions(req) {
  return {
    providerOptions: req.app.locals.resumeMatcherProviderOptions || {},
    extractionOptions: req.app.locals.resumeMatcherExtractionOptions || {},
  };
}

export function statusHandler(req, res, next) {
  try {
    const { providerOptions } = resolveMatcherOptions(req);
    return res.status(200).json(getResumeMatcherStatus({ providerOptions }));
  } catch (err) {
    return next(err);
  }
}

export async function analyzeHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const { providerOptions, extractionOptions } = resolveMatcherOptions(req);
    const result = await analyzeResumeJobMatch({
      db,
      userId: req.user.id,
      uploadDir,
      input: req.body,
      providerOptions,
      extractionOptions,
    });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export function listAnalysesHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listResumeMatchAnalyses({
      db,
      userId: req.user.id,
      query: req.validatedQuery || req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function getAnalysisHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const result = getResumeMatchAnalysis({
      db,
      userId: req.user.id,
      analysisId: id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteAnalysisHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const result = deleteResumeMatchAnalysis({
      db,
      userId: req.user.id,
      analysisId: id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
