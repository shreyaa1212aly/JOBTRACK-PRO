import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateParams, validateQuery } from '../middleware/validate.js';
import {
  notificationIdParamSchema,
  listNotificationsQuerySchema,
} from '../validators/reminderSchemas.js';
import {
  listNotificationsHandler,
  unreadCountHandler,
  markReadHandler,
  markAllReadHandler,
} from '../controllers/notificationController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listNotificationsQuerySchema), listNotificationsHandler);
router.get('/unread-count', unreadCountHandler);
router.post('/read-all', markAllReadHandler);
router.patch('/:id/read', validateParams(notificationIdParamSchema), markReadHandler);

export default router;
