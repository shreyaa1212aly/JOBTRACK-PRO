import { Router } from 'express';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  resendVerificationSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../validators/authSchemas.js';
import {
  register,
  login,
  verifyEmail,
  resendVerification,
  emailConfigStatus,
  logout,
  me,
  updateProfile,
  changePassword,
} from '../controllers/authController.js';

const router = Router();
const isTest = env.nodeEnv === 'test';

const authLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: isTest ? 500 : 40,
  message: 'Too many authentication attempts. Please wait a few minutes before trying again.',
});

const verifyLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  maxRequests: isTest ? 500 : 20,
  message: 'Too many verification requests. Please wait a few minutes before trying again.',
});

router.get('/email-status', emailConfigStatus);
router.post('/register', authLimiter, validateBody(registerSchema), register);
router.post('/login', authLimiter, validateBody(loginSchema), login);
router.post('/verify-email', verifyLimiter, validateBody(verifyEmailSchema), verifyEmail);
router.post(
  '/resend-verification',
  verifyLimiter,
  validateBody(resendVerificationSchema),
  resendVerification
);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, me);
router.patch('/profile', requireAuth, validateBody(updateProfileSchema), updateProfile);
router.patch('/password', requireAuth, validateBody(changePasswordSchema), changePassword);

export default router;
