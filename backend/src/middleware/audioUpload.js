import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export const ALLOWED_AUDIO_EXTENSION_MIMES = Object.freeze({
  '.wav': new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/vnd.wave']),
  '.mp3': new Set(['audio/mpeg', 'audio/mp3']),
  '.ogg': new Set(['audio/ogg', 'application/ogg']),
  '.flac': new Set(['audio/flac', 'audio/x-flac']),
  '.aac': new Set(['audio/aac', 'audio/x-aac']),
  '.m4a': new Set(['audio/mp4', 'audio/x-m4a', 'audio/m4a']),
});

export const CANONICAL_AUDIO_MIME_BY_EXT = Object.freeze({
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
});

function normalizeMimeType(rawMime) {
  return String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

function parsePositiveNumber(val) {
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Inspects a RIFF/WAVE PCM buffer and computes exact audio duration in seconds.
 * Returns null if the buffer is not a valid WAV file with fmt and data chunks.
 *
 * @param {Buffer} buffer
 * @returns {number | null}
 */
export function parseWavDurationSeconds(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    return null;
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }

  let byteRate = null;
  let dataSize = null;
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkDataStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkDataStart + 16 <= buffer.length) {
      const channels = buffer.readUInt16LE(chunkDataStart + 2);
      const sampleRate = buffer.readUInt32LE(chunkDataStart + 4);
      const headerByteRate = buffer.readUInt32LE(chunkDataStart + 8);
      const bitsPerSample = buffer.readUInt16LE(chunkDataStart + 14);
      byteRate =
        headerByteRate > 0
          ? headerByteRate
          : channels > 0 && sampleRate > 0 && bitsPerSample > 0
            ? (sampleRate * channels * bitsPerSample) / 8
            : null;
    } else if (chunkId === 'data') {
      const availableBytes = Math.max(0, buffer.length - chunkDataStart);
      dataSize = Math.min(chunkSize, availableBytes);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 && chunkId !== 'data') {
      break;
    }
    offset = chunkDataStart + paddedSize;
  }

  if (!byteRate || dataSize === null || dataSize <= 0) {
    return null;
  }

  return dataSize / byteRate;
}

export function handleAudioUpload(req, res, next) {
  const sttOptions = req.app?.locals?.copilotSttOptions || {};
  const maxAudioBytes = parsePositiveNumber(sttOptions.maxAudioBytes) ?? env.sttMaxAudioBytes;
  const maxDurationSeconds =
    parsePositiveNumber(sttOptions.maxDurationSeconds) ?? env.sttMaxDurationSeconds;
  const maxMbLabel = Math.max(1, Math.round((maxAudioBytes / (1024 * 1024)) * 10) / 10);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxAudioBytes,
      files: 1,
    },
    fileFilter(_req, file, cb) {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = normalizeMimeType(file.mimetype);
      const allowedMimes = ALLOWED_AUDIO_EXTENSION_MIMES[ext];

      if (!allowedMimes || !allowedMimes.has(mime)) {
        return cb(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Unsupported audio format. Allowed formats: WAV, MP3, OGG, FLAC, AAC, M4A.',
            [
              {
                field: 'audio',
                message: 'Upload a valid .wav, .mp3, .ogg, .flac, .aac, or .m4a audio recording',
              },
            ]
          )
        );
      }
      return cb(null, true);
    },
  }).single('audio');

  upload(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError || err?.name === 'MulterError') {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? `Audio recording exceeds maximum allowed size of ${maxMbLabel} MB.`
            : err.message || 'Audio upload validation failed.';
        return next(new AppError(400, 'VALIDATION_ERROR', msg, [{ field: 'audio', message: msg }]));
      }
      return next(err);
    }

    if (!req.file || !Buffer.isBuffer(req.file.buffer) || req.file.buffer.length === 0) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Audio recording file is required and cannot be empty.', [
          { field: 'audio', message: 'Attach a non-empty audio file' },
        ])
      );
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const canonicalMime = CANONICAL_AUDIO_MIME_BY_EXT[ext] || normalizeMimeType(req.file.mimetype);
    req.file.canonicalMimeType = canonicalMime;
    req.file.safeFilename = `voice-query${ext || '.wav'}`;

    if (ext === '.wav') {
      const wavDuration = parseWavDurationSeconds(req.file.buffer);
      if (wavDuration === null) {
        return next(
          new AppError(400, 'VALIDATION_ERROR', 'Invalid or corrupted WAV audio recording.', [
            { field: 'audio', message: 'Audio bytes do not form a valid PCM WAV recording' },
          ])
        );
      }
      if (wavDuration < 0.1) {
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'Recording is too short. Please record at least 0.1 seconds of audio.',
            [{ field: 'audio', message: 'Minimum audio duration is 0.1 seconds' }]
          )
        );
      }
      if (wavDuration > maxDurationSeconds + 0.5) {
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            `Recording exceeds the ${maxDurationSeconds}-second limit for voice transcription.`,
            [
              {
                field: 'audio',
                message: `Maximum supported audio duration is ${maxDurationSeconds} seconds`,
              },
            ]
          )
        );
      }
      req.file.measuredDurationSeconds = Math.round(wavDuration * 100) / 100;
    }

    return next();
  });
}
