import { z } from 'zod';

export const VALID_CONTACT_STATUSES = [
  'active',
  'waiting_reply',
  'in_touch',
  'cold',
  'archived',
];

export const VALID_INTERACTION_TYPES = [
  'call',
  'email',
  'meeting',
  'message',
  'follow_up',
];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);
const emptyToNull = (val) => (val === '' ? null : val);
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

function parseOptionalBoolean(val) {
  if (val === undefined || val === null || val === '') {
    return undefined;
  }
  if (typeof val === 'boolean') {
    return val;
  }
  if (typeof val === 'string') {
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
  }
  return val;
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

function isValidLastContacted(value) {
  if (isValidIsoDate(value)) {
    return true;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return !Number.isNaN(Date.parse(value));
  }
  return false;
}

function isValidHttpUrl(value) {
  if (value === '') {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const isoDateNullableSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date')
    .nullable()
);

const lastContactedNullableSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .refine(
      isValidLastContacted,
      'last_contacted_at must be a valid YYYY-MM-DD date or ISO datetime'
    )
    .nullable()
);

const emailOptionalSchema = z.preprocess(
  nullOrUndefinedToEmptyString,
  z
    .string()
    .trim()
    .max(254, 'Email must be 254 characters or fewer')
    .refine(
      (val) => val === '' || z.string().email().safeParse(val).success,
      'Invalid email address'
    )
);

const linkedinUrlSchema = z.preprocess(
  nullOrUndefinedToEmptyString,
  z
    .string()
    .trim()
    .max(500, 'LinkedIn URL must be 500 characters or fewer')
    .refine(isValidHttpUrl, 'LinkedIn URL must be a valid http or https URL')
);

const optionalPositiveIdArraySchema = z
  .array(
    z.coerce
      .number({ invalid_type_error: 'Application ID must be a positive integer' })
      .int('Application ID must be a positive integer')
      .positive('Application ID must be a positive integer')
  )
  .max(20, 'Cannot link more than 20 applications at once');

export const contactIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Contact ID must be a positive integer' })
      .int('Contact ID must be a positive integer')
      .positive('Contact ID must be a positive integer')
  ),
});

export const contactInteractionParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Contact ID must be a positive integer' })
      .int('Contact ID must be a positive integer')
      .positive('Contact ID must be a positive integer')
  ),
  interactionId: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Interaction ID must be a positive integer' })
      .int('Interaction ID must be a positive integer')
      .positive('Interaction ID must be a positive integer')
  ),
});

export const listContactsQuerySchema = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
  ),
  status: z.preprocess(emptyToUndefined, z.enum(VALID_CONTACT_STATUSES).optional()),
  upcoming_follow_up: z.preprocess(
    parseOptionalBoolean,
    z.boolean({ invalid_type_error: 'upcoming_follow_up must be true or false' }).optional()
  ),
  company: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(150, 'Company filter must be 150 characters or fewer').optional()
  ),
});

export const upcomingContactsQuerySchema = z.object({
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

export const createContactSchema = z.object({
  name: z
    .string({ required_error: 'Contact name is required' })
    .trim()
    .min(1, 'Contact name is required')
    .max(150, 'Contact name must be 150 characters or fewer'),
  company: z
    .string({ required_error: 'Company is required' })
    .trim()
    .min(1, 'Company is required')
    .max(150, 'Company must be 150 characters or fewer'),
  designation: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(120, 'Designation must be 120 characters or fewer')
    )
    .default(''),
  email: emailOptionalSchema.default(''),
  phone: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(40, 'Phone must be 40 characters or fewer')
    )
    .default(''),
  linkedin_url: linkedinUrlSchema.default(''),
  status: z.preprocess(
    emptyToUndefined,
    z.enum(VALID_CONTACT_STATUSES).default('active')
  ),
  next_follow_up_date: isoDateNullableSchema.optional().default(null),
  last_contacted_at: lastContactedNullableSchema.optional().default(null),
  notes: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Notes must be 5000 characters or fewer')
    )
    .default(''),
  application_ids: optionalPositiveIdArraySchema.optional(),
});

export const updateContactSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Contact name cannot be empty')
      .max(150, 'Contact name must be 150 characters or fewer')
      .optional(),
    company: z
      .string()
      .trim()
      .min(1, 'Company cannot be empty')
      .max(150, 'Company must be 150 characters or fewer')
      .optional(),
    designation: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(120, 'Designation must be 120 characters or fewer')
      )
      .optional(),
    email: emailOptionalSchema.optional(),
    phone: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(40, 'Phone must be 40 characters or fewer')
      )
      .optional(),
    linkedin_url: linkedinUrlSchema.optional(),
    status: z.enum(VALID_CONTACT_STATUSES).optional(),
    next_follow_up_date: isoDateNullableSchema.optional(),
    last_contacted_at: lastContactedNullableSchema.optional(),
    notes: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().max(5000, 'Notes must be 5000 characters or fewer')
      )
      .optional(),
    application_ids: optionalPositiveIdArraySchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasField = Object.values(data).some((val) => val !== undefined);
    if (!hasField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['root'],
        message: 'At least one contact field must be provided for update',
      });
    }
  });

export const createInteractionSchema = z.object({
  interaction_type: z.enum(VALID_INTERACTION_TYPES, {
    required_error: 'Interaction type is required',
  }),
  summary: z
    .string({ required_error: 'Interaction summary is required' })
    .trim()
    .min(1, 'Interaction summary is required')
    .max(200, 'Interaction summary must be 200 characters or fewer'),
  notes: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Notes must be 5000 characters or fewer')
    )
    .default(''),
  interaction_date: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .refine(isValidIsoDate, 'interaction_date must be a valid YYYY-MM-DD calendar date')
      .optional()
  ),
  application_id: z.preprocess(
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
      .number({ invalid_type_error: 'Application ID must be a positive integer' })
      .int('Application ID must be a positive integer')
      .positive('Application ID must be a positive integer')
      .nullable()
      .optional()
  ),
});
