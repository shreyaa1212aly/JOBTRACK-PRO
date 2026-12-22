import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  listReminders,
  createCustomReminder,
  updateReminder,
  deleteReminder,
} from '../services/reminderService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

export function listRemindersHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listReminders(db, req.user.id, req.validatedQuery ?? {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function createReminderHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = createCustomReminder(db, req.user.id, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export function updateReminderHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = updateReminder(db, req.user.id, req.validatedParams.id, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteReminderHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = deleteReminder(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
