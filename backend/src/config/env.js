import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '..');

// Load backend/.env first, then repository root .env without overwriting existing env vars
for (const envFile of [path.join(backendRoot, '.env'), path.join(repoRoot, '.env')]) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile });
  }
}

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET?.trim();

if (nodeEnv === 'production' && !rawJwtSecret) {
  throw new Error('JWT_SECRET environment variable is required in production');
}

function resolveDbPath(rawPath) {
  if (!rawPath || !rawPath.trim()) {
    return path.join(backendRoot, 'data', 'jobtrack.db');
  }
  const trimmed = rawPath.trim();
  if (trimmed === ':memory:') {
    return ':memory:';
  }
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(backendRoot, trimmed);
}

const parsedPort = Number.parseInt(process.env.PORT ?? '4000', 10);
const parsedSmtpPort = Number.parseInt(process.env.SMTP_PORT ?? '587', 10);
const parsedMaxDocSizeMb = Number.parseInt(process.env.MAX_DOCUMENT_SIZE_MB ?? '5', 10);
const maxDocumentSizeMb =
  Number.isInteger(parsedMaxDocSizeMb) && parsedMaxDocSizeMb > 0 ? parsedMaxDocSizeMb : 5;

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const parsedMaxAudioMb = Number.parseInt(process.env.STT_MAX_AUDIO_MB ?? '2', 10);
const sttMaxAudioMb =
  Number.isInteger(parsedMaxAudioMb) && parsedMaxAudioMb > 0 ? parsedMaxAudioMb : 2;

function resolveUploadDir(rawPath) {
  if (!rawPath || !rawPath.trim()) {
    return path.join(backendRoot, 'data', 'uploads');
  }
  const trimmed = rawPath.trim();
  return path.isAbsolute(trimmed) ? trimmed : path.resolve(backendRoot, trimmed);
}

export const env = Object.freeze({
  host: process.env.HOST?.trim() || '0.0.0.0',
  port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 4000,
  nodeEnv,
  jwtSecret: rawJwtSecret || 'dev-only-jobtrack-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '7d',
  dbPath: resolveDbPath(process.env.DB_PATH),
  corsOrigin: process.env.CORS_ORIGIN?.trim() || 'http://localhost:5173',
  smtpHost: process.env.SMTP_HOST?.trim() || '',
  smtpPort: Number.isInteger(parsedSmtpPort) && parsedSmtpPort > 0 ? parsedSmtpPort : 587,
  smtpSecure: process.env.SMTP_SECURE?.trim().toLowerCase() === 'true',
  smtpUser: process.env.SMTP_USER?.trim() || '',
  smtpPass: process.env.SMTP_PASS || '',
  smtpFrom: process.env.SMTP_FROM?.trim() || 'Job Track Pro <no-reply@jobtrack.local>',
  emailEnabled: process.env.EMAIL_ENABLED?.trim().toLowerCase() !== 'false',
  reminderCronSchedule: process.env.REMINDER_CRON_SCHEDULE?.trim() || '*/1 * * * *',
  reminderSchedulerEnabled:
    nodeEnv !== 'test' && process.env.REMINDER_SCHEDULER_ENABLED?.trim().toLowerCase() !== 'false',
  uploadDir: resolveUploadDir(process.env.UPLOAD_DIR),
  maxDocumentSizeMb,
  maxDocumentSizeBytes: maxDocumentSizeMb * 1024 * 1024,
  serveFrontend:
    process.env.SERVE_FRONTEND !== undefined
      ? process.env.SERVE_FRONTEND.trim().toLowerCase() === 'true'
      : nodeEnv === 'production',
  frontendDistDir: path.resolve(repoRoot, 'frontend', 'dist'),
  aiProvider: process.env.AI_PROVIDER?.trim().toLowerCase() || 'gemini',
  aiModel: process.env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  aiTimeoutMs: parsePositiveInt(process.env.AI_TIMEOUT_MS, 25_000),
  aiMaxOutputTokens: parsePositiveInt(process.env.AI_MAX_OUTPUT_TOKENS, 700),
  aiRateLimitWindowMs: parsePositiveInt(process.env.AI_RATE_LIMIT_WINDOW_MS, 60_000),
  aiRateLimitMaxRequests: parsePositiveInt(process.env.AI_RATE_LIMIT_MAX_REQUESTS, 15),
  gnaniApiKey: process.env.GNANI_API_KEY?.trim() || '',
  gnaniApiBaseUrl: (process.env.GNANI_API_BASE_URL?.trim() || 'https://api.vachana.ai').replace(/\/+$/, ''),
  gnaniSttModel: process.env.GNANI_STT_MODEL?.trim() || 'prisma-v3.0',
  gnaniSttLanguage: process.env.GNANI_STT_LANGUAGE?.trim() || 'en-IN',
  gnaniSttFormat: process.env.GNANI_STT_FORMAT?.trim() || 'transcribe',
  sttTimeoutMs: parsePositiveInt(process.env.STT_TIMEOUT_MS, 15_000),
  sttMaxAudioMb,
  sttMaxAudioBytes: sttMaxAudioMb * 1024 * 1024,
  sttMaxDurationSeconds: parsePositiveInt(process.env.STT_MAX_DURATION_SECONDS, 30),
  sttRateLimitWindowMs: parsePositiveInt(process.env.STT_RATE_LIMIT_WINDOW_MS, 60_000),
  sttRateLimitMaxRequests: parsePositiveInt(process.env.STT_RATE_LIMIT_MAX_REQUESTS, 10),
});
