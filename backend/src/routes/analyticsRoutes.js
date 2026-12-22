import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import {
  getSummary,
  getDistribution,
  getTrends,
} from '../controllers/analyticsController.js';

const trendsQuerySchema = z.object({
  months: z.preprocess(
    (val) => (val === undefined || val === '' ? undefined : val),
    z.coerce
      .number({ invalid_type_error: 'months must be an integer between 1 and 24' })
      .int('months must be an integer')
      .min(1, 'months must be at least 1')
      .max(24, 'months must be at most 24')
      .default(6)
  ),
});

const router = Router();

router.use(requireAuth);

router.get('/summary', getSummary);
router.get('/distribution', getDistribution);
router.get('/trends', validateQuery(trendsQuerySchema), getTrends);

export default router;
