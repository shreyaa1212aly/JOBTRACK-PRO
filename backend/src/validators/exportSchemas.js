import { z } from 'zod';

export const VALID_APPLICATION_STATUSES = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export const VALID_INTERVIEW_STATUSES = [
  'upcoming',
  'completed',
  'missed',
  'cancelled',
];

export const VALID_INTERVIEW_TYPES = [
  'phone',
  'video',
  'technical',
  'behavioral',
  'hr',
  'final',
];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date');

function validateDateRange(data, ctx) {
  if (data.from_date && data.to_date && data.from_date > data.to_date) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['to_date'],
      message: 'to_date must be greater than or equal to from_date',
    });
  }
}

export const applicationExportQuerySchema = z
  .object({
    from_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    to_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    status: z.preprocess(emptyToUndefined, z.enum(VALID_APPLICATION_STATUSES).optional()),
    company: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(150, 'Company filter must be 150 characters or fewer').optional()
    ),
    search: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
    ),
  })
  .superRefine(validateDateRange);

export const interviewExportQuerySchema = z
  .object({
    from_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    to_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    status: z.preprocess(emptyToUndefined, z.enum(VALID_INTERVIEW_STATUSES).optional()),
    interview_type: z.preprocess(emptyToUndefined, z.enum(VALID_INTERVIEW_TYPES).optional()),
    company: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(150, 'Company filter must be 150 characters or fewer').optional()
    ),
    search: z.preprocess(
      emptyToUndefined,
      z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
    ),
  })
  .superRefine(validateDateRange);

export const analyticsExportQuerySchema = z.object({
  months: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'months must be an integer between 1 and 24' })
      .int('months must be an integer between 1 and 24')
      .min(1, 'months must be at least 1')
      .max(24, 'months must be 24 or fewer')
      .default(6)
  ),
});
