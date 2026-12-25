import { Router } from 'express';
import { env } from '../config/env.js';
import { handleAudioUpload } from '../middleware/audioUpload.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  createTrainerSessionSchema,
  listTrainerSessionsQuerySchema,
  sessionIdParamSchema,
  speakQuestionSchema,
  submitTrainerAnswerSchema,
  trainerVoiceTranscribeSchema,
} from '../validators/interviewTrainerSchemas.js';
import {
  createSessionHandler,
  deleteSessionHandler,
  finishSessionHandler,
  getSessionHandler,
  listSessionsHandler,
  speakQuestionHandler,
  statusHandler,
  submitAnswerHandler,
  transcribeVoiceHandler,
} from '../controllers/interviewTrainerController.js';

export function createInterviewTrainerRoutes({
  rateLimitWindowMs,
  rateLimitMaxRequests,
  sttRateLimitWindowMs,
  sttRateLimitMaxRequests,
} = {}) {
  const router = Router();
  const isTest = env.nodeEnv === 'test';

  const aiTrainerLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs ?? env.aiRateLimitWindowMs,
    maxRequests: rateLimitMaxRequests ?? (isTest ? 200 : env.aiRateLimitMaxRequests),
    message: 'Too many AI Interview Trainer requests. Please wait a moment before trying again.',
  });

  const voiceLimiter = createRateLimiter({
    windowMs: sttRateLimitWindowMs ?? env.sttRateLimitWindowMs,
    maxRequests: sttRateLimitMaxRequests ?? (isTest ? 200 : env.sttRateLimitMaxRequests),
    message: 'Too many voice requests. Please wait before trying again.',
  });

  router.use(requireAuth);

  router.get('/status', statusHandler);
  router.post(
    '/voice/transcribe',
    voiceLimiter,
    handleAudioUpload,
    validateBody(trainerVoiceTranscribeSchema),
    transcribeVoiceHandler
  );
  router.post(
    '/voice/speak',
    voiceLimiter,
    validateBody(speakQuestionSchema),
    speakQuestionHandler
  );
  router.get('/sessions', validateQuery(listTrainerSessionsQuerySchema), listSessionsHandler);
  router.post(
    '/sessions',
    aiTrainerLimiter,
    validateBody(createTrainerSessionSchema),
    createSessionHandler
  );
  router.get('/sessions/:id', validateParams(sessionIdParamSchema), getSessionHandler);
  router.post(
    '/sessions/:id/answer',
    aiTrainerLimiter,
    validateParams(sessionIdParamSchema),
    validateBody(submitTrainerAnswerSchema),
    submitAnswerHandler
  );
  router.post(
    '/sessions/:id/finish',
    aiTrainerLimiter,
    validateParams(sessionIdParamSchema),
    finishSessionHandler
  );
  router.delete('/sessions/:id', validateParams(sessionIdParamSchema), deleteSessionHandler);

  return router;
}

export default createInterviewTrainerRoutes();
