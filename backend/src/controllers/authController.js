import {
  registerUser,
  loginUser,
  updateProfile as updateUserProfile,
  changePassword as updateUserPassword,
} from '../services/authService.js';

export async function register(req, res, next) {
  try {
    const db = req.app.locals.db;
    const result = await registerUser(db, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const db = req.app.locals.db;
    const result = await loginUser(db, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function logout(req, res, next) {
  try {
    return res.status(200).json({ message: 'Logged out successfully' });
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
