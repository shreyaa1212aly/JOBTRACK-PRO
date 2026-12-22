import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  reminderIdParamSchema,
  listRemindersQuerySchema,
  createReminderSchema,
  updateReminderSchema,
} from '../validators/reminderSchemas.js';
import {
  listRemindersHandler,
  createReminderHandler,
  updateReminderHandler,
  deleteReminderHandler,
} from '../controllers/reminderController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listRemindersQuerySchema), listRemindersHandler);
router.post('/', validateBody(createReminderSchema), createReminderHandler);
router.patch(
  '/:id',
  validateParams(reminderIdParamSchema),
  validateBody(updateReminderSchema),
  updateReminderHandler
);
router.delete('/:id', validateParams(reminderIdParamSchema), deleteReminderHandler);

export default router;
