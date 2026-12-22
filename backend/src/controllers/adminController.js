import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  getPlatformStats,
  listAdminUsers,
  updateUserStatus,
  updateUserRole,
  deleteUserAccount,
  listAuditLogs,
} from '../services/adminService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function resolveUploadDir(req) {
  return req.app.locals.uploadDir || env.uploadDir;
}

export function getStatsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = getPlatformStats(db);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function listUsersHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listAdminUsers(db, req.validatedQuery ?? {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function updateUserStatusHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = updateUserStatus(
      db,
      req.user.id,
      req.validatedParams.id,
      req.body
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function updateUserRoleHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = updateUserRole(
      db,
      req.user.id,
      req.validatedParams.id,
      req.body
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteUserHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const result = deleteUserAccount(
      db,
      req.user.id,
      req.validatedParams.id,
      uploadDir
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function listAuditLogsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listAuditLogs(db, req.validatedQuery ?? {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
