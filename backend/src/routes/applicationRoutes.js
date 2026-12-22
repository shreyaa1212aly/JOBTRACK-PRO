import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  applicationContactParamSchema,
  applicationDocumentParamSchema,
  applicationIdParamSchema,
  attachApplicationContactSchema,
  attachApplicationDocumentSchema,
  createApplicationSchema,
  listApplicationsQuerySchema,
  updateApplicationSchema,
  updateStatusSchema,
} from '../validators/applicationSchemas.js';
import * as applicationController from '../controllers/applicationController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listApplicationsQuerySchema), applicationController.list);
router.post('/', validateBody(createApplicationSchema), applicationController.create);
router.get('/:id', validateParams(applicationIdParamSchema), applicationController.getById);
router.patch(
  '/:id',
  validateParams(applicationIdParamSchema),
  validateBody(updateApplicationSchema),
  applicationController.update
);
router.patch(
  '/:id/status',
  validateParams(applicationIdParamSchema),
  validateBody(updateStatusSchema),
  applicationController.updateStatus
);
router.delete('/:id', validateParams(applicationIdParamSchema), applicationController.remove);
router.get('/:id/history', validateParams(applicationIdParamSchema), applicationController.getHistory);
router.get(
  '/:id/documents',
  validateParams(applicationIdParamSchema),
  applicationController.listDocuments
);
router.post(
  '/:id/documents',
  validateParams(applicationIdParamSchema),
  validateBody(attachApplicationDocumentSchema),
  applicationController.attachDocument
);
router.delete(
  '/:id/documents/:documentId',
  validateParams(applicationDocumentParamSchema),
  applicationController.detachDocument
);
router.get(
  '/:id/contacts',
  validateParams(applicationIdParamSchema),
  applicationController.listContacts
);
router.post(
  '/:id/contacts',
  validateParams(applicationIdParamSchema),
  validateBody(attachApplicationContactSchema),
  applicationController.attachContact
);
router.delete(
  '/:id/contacts/:contactId',
  validateParams(applicationContactParamSchema),
  applicationController.detachContact
);

export default router;
