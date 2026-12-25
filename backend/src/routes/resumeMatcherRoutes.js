import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  analyzeResumeMatchSchema,
  listMatchesQuerySchema,
  matchIdParamSchema,
} from '../validators/resumeMatcherSchemas.js';
import {
  analyzeHandler,
  deleteAnalysisHandler,
  getAnalysisHandler,
  listAnalysesHandler,
  statusHandler,
} from '../controllers/resumeMatcherController.js';

export function createResumeMatcherRoutes({
  rateLimitWindowMs,
  rateLimitMaxRequests,
} = {}) {
  const router = Router();
  const isTest = env.nodeEnv === 'test';

  const matcherLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs ?? env.aiRateLimitWindowMs,
    maxRequests: rateLimitMaxRequests ?? (isTest ? 200 : env.aiRateLimitMaxRequests),
    message: 'Too many Resume Matcher requests. Please wait a moment before trying again.',
  });

  router.use(requireAuth);

  router.get('/status', statusHandler);
  router.get('/analyses', validateQuery(listMatchesQuerySchema), listAnalysesHandler);
  router.post(
    '/analyze',
    matcherLimiter,
    validateBody(analyzeResumeMatchSchema),
    analyzeHandler
  );
  router.get('/analyses/:id', validateParams(matchIdParamSchema), getAnalysisHandler);
  router.delete('/analyses/:id', validateParams(matchIdParamSchema), deleteAnalysisHandler);

  return router;
}

export default createResumeMatcherRoutes();
