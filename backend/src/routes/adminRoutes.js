import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  adminUserIdParamSchema,
  listAdminUsersQuerySchema,
  updateUserStatusSchema,
  updateUserRoleSchema,
  listAuditLogsQuerySchema,
} from '../validators/adminSchemas.js';
import {
  getStatsHandler,
  listUsersHandler,
  updateUserStatusHandler,
  updateUserRoleHandler,
  deleteUserHandler,
  listAuditLogsHandler,
} from '../controllers/adminController.js';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/stats', getStatsHandler);
router.get('/users', validateQuery(listAdminUsersQuerySchema), listUsersHandler);
router.patch(
  '/users/:id/status',
  validateParams(adminUserIdParamSchema),
  validateBody(updateUserStatusSchema),
  updateUserStatusHandler
);
router.patch(
  '/users/:id/role',
  validateParams(adminUserIdParamSchema),
  validateBody(updateUserRoleSchema),
  updateUserRoleHandler
);
router.delete(
  '/users/:id',
  validateParams(adminUserIdParamSchema),
  deleteUserHandler
);
router.get(
  '/audit-logs',
  validateQuery(listAuditLogsQuerySchema),
  listAuditLogsHandler
);

export default router;
