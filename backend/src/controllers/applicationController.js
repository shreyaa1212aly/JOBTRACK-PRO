import { getDb } from '../db/connection.js';
import * as applicationService from '../services/applicationService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb();
}

export function list(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = applicationService.listApplications(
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
    const result = applicationService.createApplication(db, req.user.id, req.body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export function getById(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.getApplicationById(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function update(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.updateApplication(db, req.user.id, id, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function updateStatus(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.updateApplicationStatus(db, req.user.id, id, req.body);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function remove(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.deleteApplication(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function getHistory(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.getApplicationHistory(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function listDocuments(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.listApplicationDocuments(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function attachDocument(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const { document_id: documentId } = req.body;
    const result = applicationService.attachDocumentToApplication(db, req.user.id, id, documentId);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export function detachDocument(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id, documentId } = req.validatedParams ?? req.params;
    const result = applicationService.detachDocumentFromApplication(
      db,
      req.user.id,
      id,
      documentId
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function listContacts(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const result = applicationService.listApplicationContacts(db, req.user.id, id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export function attachContact(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams ?? req.params;
    const { contact_id: contactId } = req.body;
    const result = applicationService.attachContactToApplication(db, req.user.id, id, contactId);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export function detachContact(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id, contactId } = req.validatedParams ?? req.params;
    const result = applicationService.detachContactFromApplication(
      db,
      req.user.id,
      id,
      contactId
    );
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
