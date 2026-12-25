import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  assertOwnedTrainerSession,
  deleteInterviewSession,
  finishInterviewSession,
  getInterviewSession,
  getTrainerStatus,
  listInterviewSessions,
  startInterviewSession,
  submitInterviewAnswer,
} from '../services/interviewTrainerService.js';
import {
  synthesizeSpeechWithGnani,
  transcribeAudioWithGnani,
} from '../services/sttProviderService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function resolveUploadDir(req) {
  return req.app.locals.uploadDir || env.uploadDir;
}

function resolveTrainerOptions(req) {
  return {
    providerOptions: req.app.locals.interviewTrainerProviderOptions || {},
    extractionOptions: req.app.locals.interviewTrainerExtractionOptions || {},
    sttOptions:
      req.app.locals.interviewTrainerSttOptions ||
      req.app.locals.copilotSttOptions ||
      {},
  };
}

export function statusHandler(req, res, next) {
  try {
    const { providerOptions, sttOptions } = resolveTrainerOptions(req);
    return res.status(200).json(getTrainerStatus({ providerOptions, sttOptions }));
  } catch (err) {
    return next(err);
  }
}

export function listSessionsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = listInterviewSessions({
      db,
      userId: req.user.id,
      query: req.validatedQuery || req.query,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function getSessionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const result = getInterviewSession({
      db,
      userId: req.user.id,
      sessionId: id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function createSessionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const { providerOptions, extractionOptions } = resolveTrainerOptions(req);
    const result = await startInterviewSession({
      db,
      userId: req.user.id,
      uploadDir,
      input: req.body,
      providerOptions,
      extractionOptions,
    });
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function submitAnswerHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const { providerOptions } = resolveTrainerOptions(req);
    const result = await submitInterviewAnswer({
      db,
      userId: req.user.id,
      sessionId: id,
      input: req.body,
      providerOptions,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function finishSessionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const { providerOptions } = resolveTrainerOptions(req);
    const result = await finishInterviewSession({
      db,
      userId: req.user.id,
      sessionId: id,
      providerOptions,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function deleteSessionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { id } = req.validatedParams;
    const result = deleteInterviewSession({
      db,
      userId: req.user.id,
      sessionId: id,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function transcribeVoiceHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { sttOptions } = resolveTrainerOptions(req);
    if (req.body?.sessionId !== undefined) {
      assertOwnedTrainerSession(db, req.user.id, req.body.sessionId);
    }

    const maxDuration = Number(sttOptions.maxDurationSeconds ?? env.sttMaxDurationSeconds);
    const measuredDuration = req.file?.measuredDurationSeconds ?? req.body?.durationSeconds ?? null;

    if (
      measuredDuration !== null &&
      Number.isFinite(maxDuration) &&
      measuredDuration > maxDuration + 0.5
    ) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          `Recording exceeds the ${maxDuration}-second limit for voice transcription.`,
          [{ field: 'durationSeconds', message: `Maximum duration is ${maxDuration} seconds` }]
        )
      );
    }

    const result = await transcribeAudioWithGnani({
      buffer: req.file.buffer,
      filename: req.file.safeFilename || 'voice-answer.wav',
      mimeType: req.file.canonicalMimeType || 'audio/wav',
      languageCode: req.body?.languageCode,
      durationSeconds: measuredDuration,
      sttOptions,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function speakQuestionHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const { sttOptions } = resolveTrainerOptions(req);
    if (req.body?.sessionId !== undefined) {
      assertOwnedTrainerSession(db, req.user.id, req.body.sessionId);
    }

    const result = await synthesizeSpeechWithGnani({
      text: req.body.text,
      voice: req.body.voice,
      languageCode: req.body.languageCode,
      speed: req.body.speed,
      ttsOptions: sttOptions,
    });

    res.set({
      'Content-Type': result.mimeType,
      'Content-Length': String(result.audioBuffer.length),
      'Cache-Control': 'no-store',
      'X-Voice-Provider': result.provider,
      'X-Voice-Model': result.model,
    });
    return res.status(200).send(result.audioBuffer);
  } catch (err) {
    return next(err);
  }
}
