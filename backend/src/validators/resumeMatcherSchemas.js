import { z } from 'zod';
import {
  TRAINER_DIFFICULTIES,
  TRAINER_INTERVIEW_TYPES,
} from './interviewTrainerSchemas.js';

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

export const matchIdParamSchema = z.object({
  id: positiveIntId,
});

export const analyzeResumeMatchSchema = z.object({
  document_id: positiveIntId,
  application_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  target_role: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(120, 'Target role must be 120 characters or fewer').optional().default('')
  ),
  company_name: z.preprocess(
    emptyToUndefined,
    z.string().trim().max(120, 'Company name must be 120 characters or fewer').optional().default('')
  ),
  job_description: z
    .string({ required_error: 'Job description is required' })
    .trim()
    .min(30, 'Job description must be at least 30 characters')
    .max(6000, 'Job description must be 6000 characters or fewer'),
});

export const listMatchesQuerySchema = z.object({
  application_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  document_id: z.preprocess(emptyToUndefined, positiveIntId.optional()),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const scoreField = z.number().min(0).max(100).transform((v) => Math.round(v));

export const aiResumeMatchSchema = z.object({
  compatibility_score: scoreField,
  parsed_resume: z.object({
    skills: z.array(z.string().trim().min(1)).max(40).default([]),
    education: z.array(z.string().trim().min(1)).max(15).default([]),
    projects: z.array(z.string().trim().min(1)).max(20).default([]),
    experience: z.array(z.string().trim().min(1)).max(20).default([]),
  }),
  scoring_methodology: z.object({
    summary: z.string().trim().min(10).max(1000),
    weights: z
      .array(
        z.object({
          category: z.string().trim().min(1).max(80),
          score: scoreField,
          weight_pct: z.number().min(0).max(100).transform((v) => Math.round(v)),
          rationale: z.string().trim().min(5).max(500),
        })
      )
      .min(2)
      .max(6),
  }),
  skill_matches: z
    .array(
      z.object({
        skill: z.string().trim().min(1).max(80),
        category: z.string().trim().min(1).max(60).optional().default('General'),
        match_level: z.enum(['matched', 'partial', 'missing']),
        score: scoreField,
        evidence_in_resume: z.string().trim().max(300).optional().default(''),
        jd_requirement: z.string().trim().min(1).max(300),
      })
    )
    .min(1)
    .max(25),
  matched_keywords: z.array(z.string().trim().min(1)).max(40).default([]),
  missing_keywords: z.array(z.string().trim().min(1)).max(40).default([]),
  strengths: z.array(z.string().trim().min(1)).min(1).max(8),
  weaknesses: z.array(z.string().trim().min(1)).min(1).max(8),
  recommendations: z.array(z.string().trim().min(1)).min(1).max(10),
  bullet_improvements: z
    .array(
      z.object({
        target_section: z.string().trim().min(1).max(80),
        original_bullet: z.string().trim().min(5).max(600),
        improved_bullet: z.string().trim().min(5).max(800),
        rationale: z.string().trim().min(5).max(500),
      })
    )
    .max(8)
    .default([]),
  interview_prep_focus: z.object({
    recommended_type: z.enum(TRAINER_INTERVIEW_TYPES).optional().default('Technical'),
    suggested_difficulty: z.enum(TRAINER_DIFFICULTIES).optional().default('medium'),
    focus_topics: z.array(z.string().trim().min(1)).max(8).default([]),
    practice_questions: z.array(z.string().trim().min(5)).max(6).default([]),
  }),
});
