import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../validators/authSchemas.js';
import {
  register,
  login,
  logout,
  me,
  updateProfile,
  changePassword,
} from '../controllers/authController.js';

const router = Router();

router.post('/register', validateBody(registerSchema), register);
router.post('/login', validateBody(loginSchema), login);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, me);
router.patch('/profile', requireAuth, validateBody(updateProfileSchema), updateProfile);
router.patch('/password', requireAuth, validateBody(changePasswordSchema), changePassword);

export default router;
