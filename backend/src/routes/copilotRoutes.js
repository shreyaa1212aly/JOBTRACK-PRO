import { Router } from 'express';
import { env } from '../config/env.js';
import { handleAudioUpload } from '../middleware/audioUpload.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { copilotChatSchema, copilotTranscribeSchema } from '../validators/copilotSchemas.js';
import {
  chatHandler,
  suggestionsHandler,
  transcribeHandler,
} from '../controllers/copilotController.js';

export function createCopilotRoutes({
  rateLimitWindowMs,
  rateLimitMaxRequests,
  sttRateLimitWindowMs,
  sttRateLimitMaxRequests,
} = {}) {
  const router = Router();
  const chatRateLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs ?? env.aiRateLimitWindowMs,
    maxRequests: rateLimitMaxRequests ?? env.aiRateLimitMaxRequests,
  });
  const sttRateLimiter = createRateLimiter({
    windowMs: sttRateLimitWindowMs ?? env.sttRateLimitWindowMs,
    maxRequests: sttRateLimitMaxRequests ?? env.sttRateLimitMaxRequests,
    message: 'Too many voice transcription requests. Please wait before trying again.',
  });

  router.use(requireAuth);

  router.get('/suggestions', suggestionsHandler);
  router.post('/chat', chatRateLimiter, validateBody(copilotChatSchema), chatHandler);
  router.post(
    '/transcribe',
    sttRateLimiter,
    handleAudioUpload,
    validateBody(copilotTranscribeSchema),
    transcribeHandler
  );

  return router;
}

export default createCopilotRoutes();
