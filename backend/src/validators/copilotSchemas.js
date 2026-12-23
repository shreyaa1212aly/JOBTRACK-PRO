import { z } from 'zod';

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);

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

const historyTurnSchema = z.object({
  role: z.enum(['user', 'assistant'], {
    errorMap: () => ({ message: 'History role must be user or assistant' }),
  }),
  content: z
    .string({ required_error: 'History content is required' })
    .trim()
    .min(1, 'History content cannot be empty')
    .max(2000, 'History message must be 2000 characters or fewer'),
});

export const copilotChatSchema = z.object({
  message: z
    .string({ required_error: 'Message is required' })
    .trim()
    .min(1, 'Message is required')
    .max(2000, 'Message must be 2000 characters or fewer'),
  focusApplicationId: z.preprocess(emptyToUndefined, positiveIntIdSchema.optional()),
  documentId: z.preprocess(emptyToUndefined, positiveIntIdSchema.optional()),
  jobDescription: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(6000, 'Job description must be 6000 characters or fewer')
      .optional()
  ),
  history: z
    .array(historyTurnSchema, {
      invalid_type_error: 'History must be an array of conversation turns',
    })
    .max(6, 'History cannot exceed 6 previous turns')
    .optional()
    .default([]),
});

export const SUPPORTED_STT_LANGUAGES = Object.freeze([
  'en-IN',
  'indic-auto',
  'hi-IN',
  'bn-IN',
  'gu-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
]);

export const copilotTranscribeSchema = z.object({
  languageCode: z.preprocess(
    emptyToUndefined,
    z
      .enum(SUPPORTED_STT_LANGUAGES, {
        errorMap: () => ({
          message: `Unsupported language code. Supported options: ${SUPPORTED_STT_LANGUAGES.join(', ')}`,
        }),
      })
      .optional()
  ),
  durationSeconds: z.preprocess(
    emptyToUndefined,
    z
      .coerce.number({ invalid_type_error: 'durationSeconds must be a valid number' })
      .min(0.1, 'Recording must be at least 0.1 seconds')
      .max(30.5, 'Recording cannot exceed 30 seconds')
      .optional()
  ),
});
