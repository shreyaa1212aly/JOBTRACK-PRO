import { z } from 'zod';

export const VALID_STATUSES = [
  'Saved',
  'Applied',
  'Interviewing',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export const VALID_WORK_MODES = ['Remote', 'Hybrid', 'Onsite'];

export const VALID_SORT_FIELDS = [
  'applied_date',
  'created_at',
  'updated_at',
  'company',
  'status',
];

export const VALID_SORT_ORDERS = ['asc', 'desc'];

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);
const emptyToNull = (val) => (val === '' ? null : val);
const nullOrUndefinedToEmptyString = (val) => (val === null || val === undefined ? '' : val);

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

const isoDateSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date')
    .nullable()
);

const jobUrlSchema = z.preprocess(
  nullOrUndefinedToEmptyString,
  z
    .string()
    .trim()
    .max(2048, 'Job URL must be 2048 characters or fewer')
    .refine(isValidHttpUrl, 'Job URL must be a valid http or https URL')
);

const salaryValueSchema = z.preprocess(
  (val) => {
    if (val === '' || val === null || val === undefined) {
      return val === undefined ? undefined : null;
    }
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') {
        return null;
      }
      const num = Number(trimmed);
      return Number.isNaN(num) ? val : num;
    }
    return val;
  },
  z
    .number({ invalid_type_error: 'Salary must be a valid integer' })
    .int('Salary must be a whole integer')
    .min(0, 'Salary must be 0 or greater')
    .nullable()
);

const positiveIntIdSchema = z.preprocess(
  (val) => {
    if (typeof val === 'number') {
      return val;
    }
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
      return Number(val.trim());
    }
    return NaN;
  },
  z
    .number({ invalid_type_error: 'ID must be a positive integer' })
    .int('ID must be a positive integer')
    .positive('ID must be a positive integer')
);

const documentIdsSchema = z
  .array(
    z.coerce
      .number({ invalid_type_error: 'Each document ID must be a positive integer' })
      .int('Each document ID must be a positive integer')
      .positive('Each document ID must be a positive integer'),
    { invalid_type_error: 'document_ids must be an array of positive integers' }
  )
  .max(20, 'At most 20 documents can be linked to an application');

const contactIdsSchema = z
  .array(
    z.coerce
      .number({ invalid_type_error: 'Each contact ID must be a positive integer' })
      .int('Each contact ID must be a positive integer')
      .positive('Each contact ID must be a positive integer'),
    { invalid_type_error: 'contact_ids must be an array of positive integers' }
  )
  .max(20, 'At most 20 contacts can be linked to an application');

export const applicationIdParamSchema = z.object({
  id: z.preprocess(
    (val) => {
      if (typeof val === 'number') {
        return val;
      }
      if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
        return Number(val.trim());
      }
      return NaN;
    },
    z
      .number({ invalid_type_error: 'Application ID must be a positive integer' })
      .int('Application ID must be a positive integer')
      .positive('Application ID must be a positive integer')
  ),
});

export const applicationDocumentParamSchema = z.object({
  id: applicationIdParamSchema.shape.id,
  documentId: positiveIntIdSchema,
});

export const attachApplicationDocumentSchema = z.object({
  document_id: positiveIntIdSchema,
});

export const applicationContactParamSchema = z.object({
  id: applicationIdParamSchema.shape.id,
  contactId: positiveIntIdSchema,
});

export const attachApplicationContactSchema = z.object({
  contact_id: positiveIntIdSchema,
});

export const listApplicationsQuerySchema = z.object({
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
  ),
  status: z.preprocess(emptyToUndefined, z.enum(VALID_STATUSES).optional()),
  work_mode: z.preprocess(emptyToUndefined, z.enum(VALID_WORK_MODES).optional()),
  sort_by: z.preprocess(emptyToUndefined, z.enum(VALID_SORT_FIELDS).default('updated_at')),
  sort_order: z.preprocess(emptyToUndefined, z.enum(VALID_SORT_ORDERS).default('desc')),
  page: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Page must be a positive integer' })
      .int('Page must be a positive integer')
      .min(1, 'Page must be at least 1')
      .default(1)
  ),
  limit: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Limit must be an integer between 1 and 100' })
      .int('Limit must be an integer between 1 and 100')
      .min(1, 'Limit must be at least 1')
      .max(100, 'Limit must be 100 or fewer')
      .default(20)
  ),
});

export const createApplicationSchema = z
  .object({
    company: z
      .string({ required_error: 'Company is required' })
      .trim()
      .min(1, 'Company is required')
      .max(150, 'Company must be 150 characters or fewer'),
    role_title: z
      .string({ required_error: 'Role title is required' })
      .trim()
      .min(1, 'Role title is required')
      .max(150, 'Role title must be 150 characters or fewer'),
    status: z.enum(VALID_STATUSES).default('Saved'),
    applied_date: isoDateSchema.optional(),
    job_url: jobUrlSchema.default(''),
    location: z.preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(120, 'Location must be 120 characters or fewer')
    ).default(''),
    work_mode: z.enum(VALID_WORK_MODES).default('Remote'),
    salary_min: salaryValueSchema.optional().default(null),
    salary_max: salaryValueSchema.optional().default(null),
    source: z.preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(80, 'Source must be 80 characters or fewer')
    ).default(''),
    notes: z.preprocess(
      nullOrUndefinedToEmptyString,
      z.string().max(5000, 'Notes must be 5000 characters or fewer')
    ).default(''),
    document_ids: documentIdsSchema.optional(),
    contact_ids: contactIdsSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.salary_min !== null &&
      data.salary_max !== null &&
      data.salary_max < data.salary_min
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['salary_max'],
        message: 'Maximum salary must be greater than or equal to minimum salary',
      });
    }
  });

export const updateApplicationSchema = z
  .object({
    company: z
      .string()
      .trim()
      .min(1, 'Company cannot be empty')
      .max(150, 'Company must be 150 characters or fewer')
      .optional(),
    role_title: z
      .string()
      .trim()
      .min(1, 'Role title cannot be empty')
      .max(150, 'Role title must be 150 characters or fewer')
      .optional(),
    status: z.enum(VALID_STATUSES).optional(),
    applied_date: isoDateSchema.optional(),
    job_url: jobUrlSchema.optional(),
    location: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(120, 'Location must be 120 characters or fewer')
      )
      .optional(),
    work_mode: z.enum(VALID_WORK_MODES).optional(),
    salary_min: salaryValueSchema.optional(),
    salary_max: salaryValueSchema.optional(),
    source: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(80, 'Source must be 80 characters or fewer')
      )
      .optional(),
    notes: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().max(5000, 'Notes must be 5000 characters or fewer')
      )
      .optional(),
    status_note: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(500, 'Status note must be 500 characters or fewer')
      )
      .optional(),
    document_ids: documentIdsSchema.optional(),
    contact_ids: contactIdsSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const hasUpdatableField = Object.entries(data).some(
      ([key, value]) => key !== 'status_note' && value !== undefined
    );
    if (!hasUpdatableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['root'],
        message: 'At least one application field must be provided for update',
      });
    }

    if (
      data.salary_min !== undefined &&
      data.salary_max !== undefined &&
      data.salary_min !== null &&
      data.salary_max !== null &&
      data.salary_max < data.salary_min
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['salary_max'],
        message: 'Maximum salary must be greater than or equal to minimum salary',
      });
    }
  });

export const updateStatusSchema = z.object({
  status: z.enum(VALID_STATUSES),
  note: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(500, 'Status note must be 500 characters or fewer')
    )
    .default(''),
});
