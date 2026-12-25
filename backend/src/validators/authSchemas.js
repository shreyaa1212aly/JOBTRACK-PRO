import { z } from 'zod';
import { DEFAULT_TIMEZONE, isValidTimeZone } from '../utils/timezone.js';

const timezoneField = z
  .string()
  .trim()
  .min(1, 'Timezone cannot be empty')
  .max(100, 'Timezone must be at most 100 characters')
  .refine((value) => isValidTimeZone(value), {
    message: 'Invalid IANA timezone identifier',
  });

export const registerSchema = z.object({
  name: z
    .string({ required_error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address')
    .max(254, 'Email must be at most 254 characters')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
  target_role: z
    .string()
    .trim()
    .max(120, 'Target role must be at most 120 characters')
    .optional()
    .default(''),
  location: z
    .string()
    .trim()
    .max(120, 'Location must be at most 120 characters')
    .optional()
    .default(''),
  timezone: timezoneField.optional().default(DEFAULT_TIMEZONE),
}).strip();

export const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address')
    .max(254, 'Email must be at most 254 characters')
    .transform((value) => value.toLowerCase()),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required')
    .max(128, 'Password must be at most 128 characters'),
});

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must be at most 100 characters')
      .optional(),
    target_role: z
      .string()
      .trim()
      .max(120, 'Target role must be at most 120 characters')
      .optional(),
    location: z
      .string()
      .trim()
      .max(120, 'Location must be at most 120 characters')
      .optional(),
    timezone: timezoneField.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.target_role !== undefined ||
      data.location !== undefined ||
      data.timezone !== undefined,
    {
      message:
        'At least one profile field (name, target_role, location, or timezone) must be provided',
    }
  );

export const changePasswordSchema = z.object({
  current_password: z
    .string({ required_error: 'Current password is required' })
    .min(1, 'Current password is required')
    .max(128, 'Password must be at most 128 characters'),
  new_password: z
    .string({ required_error: 'New password is required' })
    .min(8, 'New password must be at least 8 characters')
    .max(128, 'New password must be at most 128 characters'),
});

export const verifyEmailSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address')
    .max(254, 'Email must be at most 254 characters')
    .transform((value) => value.toLowerCase()),
  code: z
    .string({ required_error: 'Verification code is required' })
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be a 6-digit number'),
});

export const resendVerificationSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Invalid email address')
    .max(254, 'Email must be at most 254 characters')
    .transform((value) => value.toLowerCase()),
});
