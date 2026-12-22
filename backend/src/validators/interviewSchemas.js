import { z } from 'zod';

export const VALID_INTERVIEW_TYPES = [
  'phone',
  'video',
  'technical',
  'behavioral',
  'hr',
  'final',
];

export const VALID_INTERVIEW_STATUSES = [
  'upcoming',
  'completed',
  'missed',
  'cancelled',
];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);
const nullOrUndefinedToEmptyString = (val) => (val === null || val === undefined ? '' : val);

function parsePositiveIntInput(val) {
  if (typeof val === 'number') {
    return val;
  }
  if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
    return Number(val.trim());
  }
  return NaN;
}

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

function isValidTime24(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date');

const time24Schema = z
  .string()
  .trim()
  .refine(isValidTime24, 'Time must be a valid 24-hour HH:MM value');

const positiveIdSchema = z.preprocess(
  parsePositiveIntInput,
  z
    .number({ invalid_type_error: 'ID must be a positive integer' })
    .int('ID must be a positive integer')
    .positive('ID must be a positive integer')
);

const prepChecklistItemSchema = z.object({
  id: z
    .string({ required_error: 'Checklist item id is required' })
    .trim()
    .min(1, 'Checklist item id is required')
    .max(64, 'Checklist item id must be 64 characters or fewer'),
  label: z
    .string({ required_error: 'Checklist item label is required' })
    .trim()
    .min(1, 'Checklist item label is required')
    .max(200, 'Checklist item label must be 200 characters or fewer'),
  done: z.boolean({
    required_error: 'Checklist item done flag is required',
    invalid_type_error: 'Checklist item done flag must be a boolean',
  }),
});

const prepChecklistSchema = z
  .array(prepChecklistItemSchema, {
    invalid_type_error: 'Prep checklist must be an array of checklist items',
  })
  .max(50, 'Prep checklist cannot exceed 50 items');

const durationMinutesSchema = z.preprocess(
  (val) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') {
        return val;
      }
      const parsed = Number(trimmed);
      return Number.isNaN(parsed) ? val : parsed;
    }
    return val;
  },
  z
    .number({ invalid_type_error: 'Duration must be a whole integer' })
    .int('Duration must be a whole integer')
    .min(5, 'Duration must be at least 5 minutes')
    .max(480, 'Duration must be 480 minutes or fewer')
);

export const interviewIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Interview ID must be a positive integer' })
      .int('Interview ID must be a positive integer')
      .positive('Interview ID must be a positive integer')
  ),
});

export const listInterviewsQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(VALID_INTERVIEW_STATUSES).optional()),
  interview_type: z.preprocess(emptyToUndefined, z.enum(VALID_INTERVIEW_TYPES).optional()),
  application_id: z.preprocess(emptyToUndefined, positiveIdSchema.optional()),
  from_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
  to_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
  ),
});

export const upcomingInterviewsQuerySchema = z.object({
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Limit must be an integer between 1 and 20' })
      .int('Limit must be an integer between 1 and 20')
      .min(1, 'Limit must be at least 1')
      .max(20, 'Limit must be 20 or fewer')
      .default(5)
  ),
});

export const createInterviewSchema = z.object({
  application_id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Application ID must be a positive integer' })
      .int('Application ID must be a positive integer')
      .positive('Application ID must be a positive integer')
  ),
  interview_type: z.enum(VALID_INTERVIEW_TYPES),
  status: z.preprocess(emptyToUndefined, z.enum(VALID_INTERVIEW_STATUSES).default('upcoming')),
  scheduled_date: isoDateSchema,
  scheduled_time: time24Schema,
  duration_minutes: z.preprocess(emptyToUndefined, durationMinutesSchema.default(45)),
  location_or_link: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(500, 'Location or link must be 500 characters or fewer')
    )
    .default(''),
  interviewer_name: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(150, 'Interviewer name must be 150 characters or fewer')
    )
    .default(''),
  prep_checklist: prepChecklistSchema.optional().default([]),
  questions: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Questions must be 5000 characters or fewer')
    )
    .default(''),
  feedback: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Feedback must be 5000 characters or fewer')
    )
    .default(''),
  notes: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Notes must be 5000 characters or fewer')
    )
    .default(''),
});

export const updateInterviewSchema = z
  .object({
    application_id: positiveIdSchema.optional(),
    interview_type: z.enum(VALID_INTERVIEW_TYPES).optional(),
    status: z.enum(VALID_INTERVIEW_STATUSES).optional(),
    scheduled_date: isoDateSchema.optional(),
    scheduled_time: time24Schema.optional(),
    duration_minutes: durationMinutesSchema.optional(),
    location_or_link: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(500, 'Location or link must be 500 characters or fewer')
      )
      .optional(),
    interviewer_name: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(150, 'Interviewer name must be 150 characters or fewer')
      )
      .optional(),
    prep_checklist: prepChecklistSchema.optional(),
    questions: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().max(5000, 'Questions must be 5000 characters or fewer')
      )
      .optional(),
    feedback: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().max(5000, 'Feedback must be 5000 characters or fewer')
      )
      .optional(),
    notes: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().max(5000, 'Notes must be 5000 characters or fewer')
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasUpdatableField = Object.values(data).some((value) => value !== undefined);
    if (!hasUpdatableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['root'],
        message: 'At least one interview field must be provided for update',
      });
    }
  });
