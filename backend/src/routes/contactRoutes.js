import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  contactIdParamSchema,
  contactInteractionParamSchema,
  listContactsQuerySchema,
  upcomingContactsQuerySchema,
  createContactSchema,
  updateContactSchema,
  createInteractionSchema,
} from '../validators/contactSchemas.js';
import {
  listContactsHandler,
  upcomingContactsHandler,
  createContactHandler,
  getContactHandler,
  updateContactHandler,
  deleteContactHandler,
  addInteractionHandler,
  deleteInteractionHandler,
} from '../controllers/contactController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listContactsQuerySchema), listContactsHandler);
router.get('/upcoming', validateQuery(upcomingContactsQuerySchema), upcomingContactsHandler);
router.post('/', validateBody(createContactSchema), createContactHandler);
router.get('/:id', validateParams(contactIdParamSchema), getContactHandler);
router.patch(
  '/:id',
  validateParams(contactIdParamSchema),
  validateBody(updateContactSchema),
  updateContactHandler
);
router.delete('/:id', validateParams(contactIdParamSchema), deleteContactHandler);

router.post(
  '/:id/interactions',
  validateParams(contactIdParamSchema),
  validateBody(createInteractionSchema),
  addInteractionHandler
);
router.delete(
  '/:id/interactions/:interactionId',
  validateParams(contactInteractionParamSchema),
  deleteInteractionHandler
);

export default router;
