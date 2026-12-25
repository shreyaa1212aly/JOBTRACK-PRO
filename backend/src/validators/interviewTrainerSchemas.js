import { z } from 'zod';

export const EXPERIENCE_LEVELS = Object.freeze(['entry', 'mid', 'senior', 'lead']);
export const TRAINER_INTERVIEW_TYPES = Object.freeze([
  'HR',
  'Technical',
  'Behavioral',
  'Software Development',
  'DSA',
  'AI/ML',
  'System Design',
]);
export const TRAINER_DIFFICULTIES = Object.freeze(['easy', 'medium', 'hard']);
export const SESSION_STATUSES = Object.freeze(['in_progress', 'completed', 'abandoned']);
export const INTERVIEW_MODES = Object.freeze(['text', 'voice']);

const emptyToUndefined = (val) => (val === '' || val === null ? undefined : val);

const positiveIntId = z.preprocess(
  (val) => {
    if (typeof val === 'number') return val;
    if (typeof val === 'string' && /^\d+$/.test(val.trim())) return Number(val.trim());
    return NaN;
  },
  z
    .number({ invalid_type_error: 'ID must be a positive integer' })
    .int('ID must be a positive integer')
    .positive('ID must be a positive integer')
);

export const sessionIdParamSchema = z.object({
  id: positiveIntId,
});

export const createTrainerSessionSchema = z.object({
  target_role: z
    .string({ required_error: 'Target job role is required' })
    .trim()
    .min(2, 'Target job role must be at least 2 characters')
    .max(120, 'Target job role must be 120 characters or fewer'),
  experience_level: z.enum(EXPERIENCE_LEVELS).optional().default('mid'),
  interview_type: z.enum(TRAINER_INTERVIEW_TYPES, {
    errorMap: () => ({
      message: `Interview type must be one of: ${TRAINER_INTERVIEW_TYPES.join(', ')}`,
    }),
  }),
  difficulty: z.enum(TRAINER_DIFFICULTIES).optional().default('medium'),
  question_count: z.coerce
    .number({ invalid_type_error: 'Question count must be a number' })
    .int('Question count must be a whole number')
    .min(3, 'Interview must have at least 3 questions')
    .max(10, 'Interview cannot exceed 10 questions')
    .optional()
    .default(5),
  preferred_mode: z.enum(INTERVIEW_MODES).optional().default('text'),
  application_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  document_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  job_description: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .max(6000, 'Job description must be 6000 characters or fewer')
      .optional()
      .default('')
  ),
});

export const submitTrainerAnswerSchema = z.object({
  answer: z
    .string({ required_error: 'Answer is required' })
    .trim()
    .min(1, 'Please enter your answer before submitting')
    .max(5000, 'Answer must be 5000 characters or fewer'),
  answer_source: z.enum(['text', 'voice']).optional().default('text'),
  turn_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
});

export const speakQuestionSchema = z.object({
  text: z
    .string({ required_error: 'Question text is required' })
    .trim()
    .min(1, 'Question text cannot be empty')
    .max(2500, 'Question text must be 2500 characters or fewer'),
  sessionId: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  languageCode: z.preprocess(
    emptyToUndefined,
    z.enum(['en-IN', 'hi-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'bn-IN', 'gu-IN', 'pa-IN']).optional()
  ),
  voice: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(64).optional()
  ),
  speed: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ invalid_type_error: 'Speed must be a valid number' })
      .min(0.5, 'Speed must be at least 0.5')
      .max(2.0, 'Speed must be at most 2.0')
      .optional()
  ),
});

export const trainerVoiceTranscribeSchema = z.object({
  sessionId: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  languageCode: z.preprocess(
    emptyToUndefined,
    z
      .enum([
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
      ])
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

export const listTrainerSessionsQuerySchema = z.object({
  status: z.preprocess(emptyToUndefined, z.enum(SESSION_STATUSES).optional()),
  interview_type: z.preprocess(emptyToUndefined, z.enum(TRAINER_INTERVIEW_TYPES).optional()),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const aiQuestionSchema = z.object({
  question_text: z.string().trim().min(10).max(1500),
  question_topic: z.string().trim().min(1).max(120),
  is_follow_up: z.boolean().optional().default(false),
});

const scoreField = z.number().min(0).max(100).transform((v) => Math.round(v));

export const aiTurnEvaluationSchema = z.object({
  overall_score: scoreField,
  communication_score: scoreField,
  technical_accuracy_score: z
    .number()
    .min(0)
    .max(100)
    .transform((v) => Math.round(v))
    .nullable()
    .optional()
    .default(null),
  relevance_score: scoreField,
  strengths: z.array(z.string().trim().min(1)).min(1).max(6),
  weaknesses: z.array(z.string().trim().min(1)).min(1).max(6),
  feedback: z.string().trim().min(10).max(2000),
  suggested_answer: z.string().trim().min(10).max(3000),
  recommendations: z.array(z.string().trim().min(1)).min(1).max(6),
});

export const aiAnswerWithNextSchema = z.object({
  evaluation: aiTurnEvaluationSchema,
  next_question: aiQuestionSchema,
});

export const aiFinalReportSchema = z.object({
  summary: z.string().trim().min(10).max(2000),
  readiness_level: z.enum([
    'needs_practice',
    'developing',
    'interview_ready',
    'strong_hire_signal',
  ]),
  strengths: z.array(z.string().trim().min(1)).min(1).max(6),
  weaknesses: z.array(z.string().trim().min(1)).min(1).max(6),
  recommendations: z.array(z.string().trim().min(1)).min(1).max(6),
});
