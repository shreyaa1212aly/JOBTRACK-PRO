import { z } from 'zod';

export const VALID_REMINDER_TYPES = [
  'follow_up',
  'interview',
  'thank_you',
  'custom',
];

export const VALID_REMINDER_STATUSES = [
  'pending',
  'triggered',
  'completed',
  'cancelled',
];

export const VALID_UPDATABLE_REMINDER_STATUSES = [
  'pending',
  'completed',
  'cancelled',
];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);
const emptyToNull = (val) => (val === '' ? null : val);
const nullOrUndefinedToEmptyString = (val) => (val === null || val === undefined ? '' : val);

const ISO_DATETIME_WITH_TZ =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i;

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

function isValidIsoDateTime(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  if (!ISO_DATETIME_WITH_TZ.test(trimmed)) {
    return false;
  }
  const parsed = Date.parse(trimmed);
  return !Number.isNaN(parsed);
}

const positiveIdSchema = z.preprocess(
  parsePositiveIntInput,
  z
    .number({ invalid_type_error: 'ID must be a positive integer' })
    .int('ID must be a positive integer')
    .positive('ID must be a positive integer')
);

const optionalNullableIdSchema = z.preprocess(
  (val) => {
    if (val === undefined) {
      return undefined;
    }
    if (val === null || val === '') {
      return null;
    }
    return parsePositiveIntInput(val);
  },
  z
    .number({ invalid_type_error: 'ID must be a positive integer' })
    .int('ID must be a positive integer')
    .positive('ID must be a positive integer')
    .nullable()
);

const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date');

const time24Schema = z
  .string()
  .trim()
  .refine(isValidTime24, 'Time must be a valid 24-hour HH:MM value');

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine(
    isValidIsoDateTime,
    'due_at must be a valid ISO-8601 UTC/offset datetime string'
  )
  .transform((val) => new Date(val).toISOString());

export const reminderIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Reminder ID must be a positive integer' })
      .int('Reminder ID must be a positive integer')
      .positive('Reminder ID must be a positive integer')
  ),
});

export const notificationIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Notification ID must be a positive integer' })
      .int('Notification ID must be a positive integer')
      .positive('Notification ID must be a positive integer')
  ),
});

export const listRemindersQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(VALID_REMINDER_STATUSES).optional()),
  reminder_type: z.preprocess(emptyToUndefined, z.enum(VALID_REMINDER_TYPES).optional()),
  application_id: z.preprocess(emptyToUndefined, positiveIdSchema.optional()),
  interview_id: z.preprocess(emptyToUndefined, positiveIdSchema.optional()),
});

export const createReminderSchema = z
  .object({
    title: z
      .string({ required_error: 'Reminder title is required' })
      .trim()
      .min(1, 'Reminder title is required')
      .max(200, 'Reminder title must be 200 characters or fewer'),
    message: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(2000, 'Reminder message must be 2000 characters or fewer')
      )
      .default(''),
    reminder_type: z.preprocess(
      emptyToUndefined,
      z.enum(VALID_REMINDER_TYPES).default('custom')
    ),
    due_at: z.preprocess(emptyToUndefined, isoDateTimeSchema.optional()),
    due_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    due_time: z.preprocess(emptyToUndefined, time24Schema.optional()),
    application_id: optionalNullableIdSchema.optional(),
    interview_id: optionalNullableIdSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.due_at && !data.due_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['due_date'],
        message: 'Either due_at or due_date is required',
      });
    }
    if (!data.due_at && !data.due_date && data.due_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['due_date'],
        message: 'due_date is required when due_time is provided',
      });
    }
  });

export const updateReminderSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Reminder title cannot be empty')
      .max(200, 'Reminder title must be 200 characters or fewer')
      .optional(),
    message: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(2000, 'Reminder message must be 2000 characters or fewer')
      )
      .optional(),
    due_at: z.preprocess(emptyToUndefined, isoDateTimeSchema.optional()),
    due_date: z.preprocess(emptyToUndefined, isoDateSchema.optional()),
    due_time: z.preprocess(emptyToUndefined, time24Schema.optional()),
    status: z.enum(VALID_UPDATABLE_REMINDER_STATUSES).optional(),
  })
  .superRefine((data, ctx) => {
    const hasUpdatableField = Object.values(data).some((value) => value !== undefined);
    if (!hasUpdatableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['root'],
        message: 'At least one reminder field must be provided for update',
      });
    }
    if (data.due_time !== undefined && data.due_date === undefined && data.due_at === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['due_date'],
        message: 'due_date is required when updating due_time',
      });
    }
  });

export const listNotificationsQuerySchema = z.object({
  unread_only: z.preprocess((val) => {
    if (val === undefined || val === '' || val === null) {
      return false;
    }
    if (val === true || val === 'true' || val === '1') {
      return true;
    }
    if (val === false || val === 'false' || val === '0') {
      return false;
    }
    return val;
  }, z.boolean({ invalid_type_error: 'unread_only must be a boolean' }).default(false)),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Limit must be an integer between 1 and 100' })
      .int('Limit must be an integer between 1 and 100')
      .min(1, 'Limit must be at least 1')
      .max(100, 'Limit must be 100 or fewer')
      .default(30)
  ),
});
