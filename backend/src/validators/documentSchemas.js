import { z } from 'zod';

export const VALID_DOCUMENT_TYPES = ['resume', 'cover_letter'];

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

export const documentIdParamSchema = z.object({
  id: z.preprocess(
    parsePositiveIntInput,
    z
      .number({ invalid_type_error: 'Document ID must be a positive integer' })
      .int('Document ID must be a positive integer')
      .positive('Document ID must be a positive integer')
  ),
});

export const listDocumentsQuerySchema = z.object({
  document_type: z.preprocess(emptyToUndefined, z.enum(VALID_DOCUMENT_TYPES).optional()),
  search: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(200, 'Search query must be 200 characters or fewer').optional()
  ),
  is_default: z.preprocess(
    parseOptionalBoolean,
    z.boolean({ invalid_type_error: 'is_default must be true or false' }).optional()
  ),
});

export const createDocumentFieldsSchema = z
  .object({
    document_type: z.enum(VALID_DOCUMENT_TYPES, {
      required_error: 'Document type is required',
      invalid_type_error: 'Document type must be resume or cover_letter',
    }),
    name: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .min(1, 'Document name must be at least 1 character')
        .max(150, 'Document name must be 150 characters or fewer')
        .optional()
    ),
    is_default: z
      .preprocess(
        parseOptionalBoolean,
        z.boolean({ invalid_type_error: 'is_default must be a boolean' }).optional()
      )
      .default(false),
    version_note: z
      .preprocess(
        nullOrUndefinedToEmptyString,
        z.string().trim().max(500, 'Version note must be 500 characters or fewer')
      )
      .default(''),
  })
  .superRefine((data, ctx) => {
    if (data.document_type !== 'resume' && data.is_default === true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['is_default'],
        message: 'Only resumes can be set as the default document',
      });
    }
  });

export const updateDocumentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Document name cannot be empty')
      .max(150, 'Document name must be 150 characters or fewer')
      .optional(),
    is_default: z
      .preprocess(
        parseOptionalBoolean,
        z.boolean({ invalid_type_error: 'is_default must be a boolean' }).optional()
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasField = data.name !== undefined || data.is_default !== undefined;
    if (!hasField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['root'],
        message: 'At least one document field must be provided for update',
      });
    }
  });

export const uploadVersionFieldsSchema = z.object({
  version_note: z
    .preprocess(
      nullOrUndefinedToEmptyString,
      z.string().trim().max(500, 'Version note must be 500 characters or fewer')
    )
    .default(''),
});

export const downloadDocumentQuerySchema = z.object({
  version: z.preprocess(
    emptyToUndefined,
    z.preprocess(
      parsePositiveIntInput,
      z
        .number({ invalid_type_error: 'Version must be a positive integer' })
        .int('Version must be a positive integer')
        .positive('Version must be a positive integer')
    ).optional()
  ),
});
