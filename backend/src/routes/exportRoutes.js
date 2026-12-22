import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  applicationExportQuerySchema,
  interviewExportQuerySchema,
  analyticsExportQuerySchema,
} from '../validators/exportSchemas.js';
import {
  exportApplicationsCsvHandler,
  exportApplicationsPdfHandler,
  exportInterviewsCsvHandler,
  exportInterviewsPdfHandler,
  exportAnalyticsCsvHandler,
  exportAnalyticsPdfHandler,
} from '../controllers/exportController.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/applications.csv',
  validateQuery(applicationExportQuerySchema),
  exportApplicationsCsvHandler
);
router.get(
  '/applications.pdf',
  validateQuery(applicationExportQuerySchema),
  exportApplicationsPdfHandler
);
router.get(
  '/interviews.csv',
  validateQuery(interviewExportQuerySchema),
  exportInterviewsCsvHandler
);
router.get(
  '/interviews.pdf',
  validateQuery(interviewExportQuerySchema),
  exportInterviewsPdfHandler
);
router.get(
  '/analytics.csv',
  validateQuery(analyticsExportQuerySchema),
  exportAnalyticsCsvHandler
);
router.get(
  '/analytics.pdf',
  validateQuery(analyticsExportQuerySchema),
  exportAnalyticsPdfHandler
);

export default router;
