import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  createInterviewSchema,
  interviewIdParamSchema,
  listInterviewsQuerySchema,
  upcomingInterviewsQuerySchema,
  updateInterviewSchema,
} from '../validators/interviewSchemas.js';
import * as interviewController from '../controllers/interviewController.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(listInterviewsQuerySchema), interviewController.list);
router.get('/upcoming', validateQuery(upcomingInterviewsQuerySchema), interviewController.upcoming);
router.post('/', validateBody(createInterviewSchema), interviewController.create);
router.get('/:id', validateParams(interviewIdParamSchema), interviewController.getById);
router.patch(
  '/:id',
  validateParams(interviewIdParamSchema),
  validateBody(updateInterviewSchema),
  interviewController.update
);
router.delete('/:id', validateParams(interviewIdParamSchema), interviewController.remove);

export default router;
