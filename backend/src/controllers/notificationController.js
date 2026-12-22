import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  listNotifications,
  getUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/notificationService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

export function listNotificationsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const query = req.validatedQuery ?? {};
    const result = listNotifications(db, req.user.id, {
      unreadOnly: query.unread_only ?? query.unreadOnly ?? false,
      limit: query.limit ?? 30,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function unreadCountHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const unreadCount = getUnreadCount(db, req.user.id);
    return res.status(200).json({ unreadCount });
  } catch (err) {
    return next(err);
  }
}

export function markReadHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = markNotificationRead(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function markAllReadHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = markAllNotificationsRead(db, req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
