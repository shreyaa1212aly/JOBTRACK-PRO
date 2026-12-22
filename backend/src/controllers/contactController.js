import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import {
  listContacts,
  getUpcomingFollowUps,
  createContact,
  getContactById,
  updateContact,
  deleteContact,
  addInteraction,
  deleteInteraction,
} from '../services/contactService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

export function listContactsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listContacts(db, req.user.id, req.validatedQuery ?? {});
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function upcomingContactsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const limit = req.validatedQuery?.limit ?? 5;
    const result = getUpcomingFollowUps(db, req.user.id, { limit });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function createContactHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = createContact(db, req.user.id, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export function getContactHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = getContactById(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function updateContactHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = updateContact(db, req.user.id, req.validatedParams.id, req.body);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteContactHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = deleteContact(db, req.user.id, req.validatedParams.id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function addInteractionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = addInteraction(db, req.user.id, req.validatedParams.id, req.body);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteInteractionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = deleteInteraction(
      db,
      req.user.id,
      req.validatedParams.id,
      req.validatedParams.interactionId
    );
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
