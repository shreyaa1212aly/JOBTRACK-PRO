import { getDb } from '../db/connection.js';
import * as interviewService from '../services/interviewService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb();
}

export function list(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = interviewService.listInterviews(
      db,
      req.user.id,
      req.validatedQuery ?? req.query
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function upcoming(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = interviewService.getUpcomingInterviews(
      db,
      req.user.id,
      req.validatedQuery ?? req.query
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function create(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = interviewService.createInterview(db, req.user.id, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export function getById(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = interviewService.getInterviewById(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function update(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = interviewService.updateInterview(db, req.user.id, id, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function remove(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = interviewService.deleteInterview(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
