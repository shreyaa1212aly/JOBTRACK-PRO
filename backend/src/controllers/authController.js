import {
  registerUser,
  loginUser,
  verifyEmailCode,
  resendVerificationCode,
  logoutUser,
  updateProfile as updateUserProfile,
  changePassword as updateUserPassword,
} from '../services/authService.js';
import { getEmailConfigurationStatus } from '../services/emailService.js';

export async function register(req, res, next) {
  try {
    const db = req.app.locals.db;
    const transport = req.app.locals.emailTransport || undefined;
    const result = await registerUser(db, req.body, { transport });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const db = req.app.locals.db;
    const transport = req.app.locals.emailTransport || undefined;
    const result = await loginUser(db, req.body, { transport });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function verifyEmail(req, res, next) {
  try {
    const db = req.app.locals.db;
    const result = verifyEmailCode(db, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function resendVerification(req, res, next) {
  try {
    const db = req.app.locals.db;
    const transport = req.app.locals.emailTransport || undefined;
    const result = await resendVerificationCode(db, req.body, { transport });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function emailConfigStatus(req, res, next) {
  try {
    const transport = req.app.locals.emailTransport || undefined;
    const status = getEmailConfigurationStatus({ transport });
    return res.status(200).json({
      configured: status.configured,
      reason: status.configured ? '' : status.reason,
    });
  } catch (err) {
    return next(err);
  }
}

export function logout(req, res, next) {
  try {
    const db = req.app.locals.db;
    const result = logoutUser(db, req.user.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function me(req, res, next) {
  try {
    return res.status(200).json({ user: req.user });
  } catch (err) {
    return next(err);
  }
}

export function updateProfile(req, res, next) {
  try {
    const db = req.app.locals.db;
    const user = updateUserProfile(db, req.user.id, req.body);
    return res.status(200).json({ user });
  } catch (err) {
    return next(err);
  }
}

export async function changePassword(req, res, next) {
  try {
    const db = req.app.locals.db;
    const result = await updateUserPassword(db, req.user.id, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
