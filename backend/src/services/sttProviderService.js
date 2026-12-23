import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

function resolveSttConfig(overrides = {}) {
  const apiKey =
    overrides.apiKey !== undefined
      ? String(overrides.apiKey || '').trim()
      : process.env.GNANI_API_KEY !== undefined
        ? String(process.env.GNANI_API_KEY || '').trim()
        : env.gnaniApiKey;

  const rawBaseUrl =
    overrides.baseUrl !== undefined
      ? String(overrides.baseUrl || '').trim()
      : process.env.GNANI_API_BASE_URL !== undefined &&
          process.env.GNANI_API_BASE_URL.trim() !== ''
        ? process.env.GNANI_API_BASE_URL.trim()
        : env.gnaniApiBaseUrl;

  const model =
    overrides.model !== undefined
      ? String(overrides.model || '').trim()
      : process.env.GNANI_STT_MODEL !== undefined && process.env.GNANI_STT_MODEL.trim() !== ''
        ? process.env.GNANI_STT_MODEL.trim()
        : env.gnaniSttModel;

  const defaultLanguage =
    overrides.defaultLanguage !== undefined
      ? String(overrides.defaultLanguage || '').trim()
      : process.env.GNANI_STT_LANGUAGE !== undefined &&
          process.env.GNANI_STT_LANGUAGE.trim() !== ''
        ? process.env.GNANI_STT_LANGUAGE.trim()
        : env.gnaniSttLanguage;

  const format =
    overrides.format !== undefined
      ? String(overrides.format || '').trim()
      : process.env.GNANI_STT_FORMAT !== undefined
        ? process.env.GNANI_STT_FORMAT.trim()
        : env.gnaniSttFormat;

  const parsedTimeout = Number(overrides.timeoutMs ?? env.sttTimeoutMs);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 15_000;

  const fetchFn = typeof overrides.fetchFn === 'function' ? overrides.fetchFn : globalThis.fetch;

  return {
    apiKey,
    baseUrl: (rawBaseUrl || 'https://api.vachana.ai').replace(/\/+$/, ''),
    model: model || 'prisma-v3.0',
    defaultLanguage: defaultLanguage || 'en-IN',
    format: format || 'transcribe',
    timeoutMs,
    fetchFn,
  };
}

function sanitizeUpstreamMessage(rawMessage, secretKey) {
  const safe = String(rawMessage || '').trim();
  if (!safe) {
    return 'Speech-to-text service encountered an upstream error.';
  }
  if (secretKey && safe.includes(secretKey)) {
    return 'Speech-to-text provider authentication or configuration error.';
  }
  return safe.slice(0, 180);
}

/**
 * Calls Gnani.ai Vachana Speech-to-Text REST API (`POST /stt/v3`) using native fetch.
 * Processes audio strictly in memory and never logs raw audio bytes, transcripts, or API keys.
 *
 * @param {object} params
 * @param {Buffer} params.buffer
 * @param {string} params.filename
 * @param {string} params.mimeType
 * @param {string} [params.languageCode]
 * @param {number} [params.durationSeconds]
 * @param {object} [params.sttOptions]
 */
export async function transcribeAudioWithGnani({
  buffer,
  filename = 'voice-query.wav',
  mimeType = 'audio/wav',
  languageCode,
  durationSeconds,
  sttOptions = {},
}) {
  const { apiKey, baseUrl, model, defaultLanguage, format, timeoutMs, fetchFn } =
    resolveSttConfig(sttOptions);

  if (!apiKey) {
    throw new AppError(
      503,
      'STT_UNAVAILABLE',
      'Voice transcription is currently unavailable because Gnani Speech-to-Text credentials are not configured on the server.'
    );
  }

  if (typeof fetchFn !== 'function') {
    throw new AppError(
      503,
      'STT_UNAVAILABLE',
      'Server runtime does not support outbound fetch requests for Speech-to-Text.'
    );
  }

  const targetLanguage = String(languageCode || defaultLanguage || 'en-IN').trim();
  const form = new FormData();
  form.append('audio_file', new Blob([buffer], { type: mimeType }), filename);
  form.append('model', model);
  form.append('language_code', targetLanguage);
  if (model === 'prisma-v3.0' && format) {
    form.append('format', format);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchFn(`${baseUrl}/stt/v3`, {
      method: 'POST',
      headers: {
        'X-API-Key-ID': apiKey,
      },
      body: form,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AppError(
        504,
        'STT_TIMEOUT',
        'Voice transcription timed out before Gnani STT responded. Please try a shorter clip.'
      );
    }
    throw new AppError(
      502,
      'STT_UPSTREAM_ERROR',
      'Unable to reach Gnani Speech-to-Text service right now. Please try again.'
    );
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    throw new AppError(
      502,
      'STT_UPSTREAM_ERROR',
      'Speech-to-text service returned an unreadable response.'
    );
  }

  if (!response.ok || payload?.success === false) {
    if (response.status === 429) {
      throw new AppError(
        429,
        'STT_PROVIDER_RATE_LIMITED',
        'Speech-to-text provider is temporarily rate-limited. Please wait a moment and try again.'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        502,
        'STT_UPSTREAM_ERROR',
        'Speech-to-text provider authentication failed. Contact your administrator.'
      );
    }
    if (response.status === 400) {
      const sanitizedMsg = sanitizeUpstreamMessage(payload?.error?.message, apiKey);
      throw new AppError(400, 'VALIDATION_ERROR', sanitizedMsg, [
        { field: 'audio', message: sanitizedMsg },
      ]);
    }
    throw new AppError(
      502,
      'STT_UPSTREAM_ERROR',
      'Speech-to-text service could not transcribe this recording right now. Please try again.'
    );
  }

  const transcript = typeof payload?.transcript === 'string' ? payload.transcript.trim() : '';
  if (!transcript) {
    throw new AppError(
      422,
      'STT_EMPTY_TRANSCRIPT',
      'No clear speech was detected in the recording. Please try speaking again or type your message.'
    );
  }

  return {
    transcript,
    provider: 'gnani',
    model: payload?.model || model,
    languageCode: targetLanguage,
    detectedLanguageCode: payload?.detected_language_code || targetLanguage,
    durationSeconds: durationSeconds ?? null,
    requestId: payload?.request_id || null,
  };
}
