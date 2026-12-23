import { env } from '../config/env.js';
import { getDb } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { askCareerCopilot, getCopilotSuggestions } from '../services/copilotService.js';
import { transcribeAudioWithGnani } from '../services/sttProviderService.js';

function resolveDb(req) {
  return req.app.locals.db || getDb(env.dbPath);
}

function resolveUploadDir(req) {
  return req.app.locals.uploadDir || env.uploadDir;
}

export async function chatHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const uploadDir = resolveUploadDir(req);
    const providerOptions = req.app.locals.copilotProviderOptions || {};
    const extractionOptions = req.app.locals.copilotExtractionOptions || {};

    const result = await askCareerCopilot({
      db,
      userId: req.user.id,
      uploadDir,
      input: req.body,
      providerOptions,
      extractionOptions,
    });

    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export function suggestionsHandler(req, res, next) {
  try {
    const db = resolveDb(req);
    const result = getCopilotSuggestions({ db, userId: req.user.id });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function transcribeHandler(req, res, next) {
  try {
    const sttOptions = req.app.locals.copilotSttOptions || {};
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
      filename: req.file.safeFilename || 'voice-query.wav',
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
