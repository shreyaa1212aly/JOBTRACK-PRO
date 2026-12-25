import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

function toWebSocketBaseUrl(httpBaseUrl) {
  const clean = String(httpBaseUrl || 'https://api.vachana.ai').replace(/\/+$/, '');
  if (clean.startsWith('https://')) {
    return `wss://${clean.slice('https://'.length)}`;
  }
  if (clean.startsWith('http://')) {
    return `ws://${clean.slice('http://'.length)}`;
  }
  return clean;
}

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

  const baseUrl = (rawBaseUrl || 'https://api.vachana.ai').replace(/\/+$/, '');

  const rawWsUrl =
    overrides.wsUrl !== undefined
      ? String(overrides.wsUrl || '').trim()
      : process.env.GNANI_STT_WS_URL !== undefined && process.env.GNANI_STT_WS_URL.trim() !== ''
        ? process.env.GNANI_STT_WS_URL.trim()
        : env.gnaniSttWsUrl;

  const wsUrl = rawWsUrl || `${toWebSocketBaseUrl(baseUrl)}/stt/v3/stream`;

  const transport =
    overrides.transport !== undefined
      ? String(overrides.transport || '').trim().toLowerCase()
      : process.env.GNANI_STT_TRANSPORT !== undefined &&
          process.env.GNANI_STT_TRANSPORT.trim() !== ''
        ? process.env.GNANI_STT_TRANSPORT.trim().toLowerCase()
        : env.gnaniSttTransport;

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

  const parsedSampleRate = Number(overrides.sttSampleRate ?? env.gnaniSttSampleRate);
  const sampleRate =
    Number.isInteger(parsedSampleRate) && parsedSampleRate > 0 ? parsedSampleRate : 16_000;

  const parsedTimeout = Number(overrides.timeoutMs ?? env.sttTimeoutMs);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 15_000;

  const parsedChunkSize = Number(overrides.chunkSize);
  const chunkSize =
    Number.isInteger(parsedChunkSize) && parsedChunkSize > 0 ? parsedChunkSize : 2048;

  const parsedPaceMs = Number(overrides.paceMs);
  const paceMs = Number.isFinite(parsedPaceMs) && parsedPaceMs >= 0 ? parsedPaceMs : 15;

  const fetchFn = typeof overrides.fetchFn === 'function' ? overrides.fetchFn : globalThis.fetch;
  const wsFactory = typeof overrides.wsFactory === 'function' ? overrides.wsFactory : null;

  return {
    apiKey,
    baseUrl,
    wsUrl,
    transport: transport === 'rest' ? 'rest' : 'stream',
    model: model || 'prisma-v3.0',
    defaultLanguage: defaultLanguage || 'en-IN',
    format: format || 'transcribe',
    sampleRate,
    timeoutMs,
    chunkSize,
    paceMs,
    fetchFn,
    wsFactory,
    hasCustomFetchFn: typeof overrides.fetchFn === 'function',
  };
}

function resolveTtsConfig(overrides = {}) {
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
    overrides.ttsModel !== undefined
      ? String(overrides.ttsModel || '').trim()
      : process.env.GNANI_TTS_MODEL !== undefined && process.env.GNANI_TTS_MODEL.trim() !== ''
        ? process.env.GNANI_TTS_MODEL.trim()
        : env.gnaniTtsModel;

  const voice =
    overrides.voice !== undefined
      ? String(overrides.voice || '').trim()
      : process.env.GNANI_TTS_VOICE !== undefined && process.env.GNANI_TTS_VOICE.trim() !== ''
        ? process.env.GNANI_TTS_VOICE.trim()
        : env.gnaniTtsVoice;

  const defaultLanguage =
    overrides.defaultLanguage !== undefined
      ? String(overrides.defaultLanguage || '').trim()
      : process.env.GNANI_TTS_LANGUAGE !== undefined &&
          process.env.GNANI_TTS_LANGUAGE.trim() !== ''
        ? process.env.GNANI_TTS_LANGUAGE.trim()
        : env.gnaniTtsLanguage;

  const parsedSpeed = Number(overrides.speed ?? env.gnaniTtsSpeed);
  const speed = Number.isFinite(parsedSpeed) && parsedSpeed > 0 ? parsedSpeed : 1;

  const parsedSampleRate = Number(overrides.sampleRate ?? env.gnaniTtsSampleRate);
  const sampleRate =
    Number.isInteger(parsedSampleRate) && parsedSampleRate > 0 ? parsedSampleRate : 48_000;

  const parsedTimeout = Number(overrides.ttsTimeoutMs ?? overrides.timeoutMs ?? env.ttsTimeoutMs);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 20_000;

  const fetchFn = typeof overrides.fetchFn === 'function' ? overrides.fetchFn : globalThis.fetch;

  return {
    apiKey,
    baseUrl: (rawBaseUrl || 'https://api.vachana.ai').replace(/\/+$/, ''),
    model: model || 'timbre-v3.0',
    voice: voice || 'Shivani',
    defaultLanguage: defaultLanguage || 'en-IN',
    speed,
    sampleRate,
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
 * Extracts raw 16-bit mono PCM payload from a RIFF/WAVE buffer for WebSocket streaming.
 * Returns null if the buffer is not a valid uncompressed PCM WAV file.
 *
 * @param {Buffer} buffer
 * @returns {{ sampleRate: number, channels: number, bitsPerSample: number, pcmBuffer: Buffer } | null}
 */
export function extractPcmFromWavBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    return null;
  }
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }

  let audioFormat = null;
  let channels = null;
  let sampleRate = null;
  let bitsPerSample = null;
  let pcmBuffer = null;
  let offset = 12;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString('ascii', offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkDataStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkDataStart + 16 <= buffer.length) {
      audioFormat = buffer.readUInt16LE(chunkDataStart);
      channels = buffer.readUInt16LE(chunkDataStart + 2);
      sampleRate = buffer.readUInt32LE(chunkDataStart + 4);
      bitsPerSample = buffer.readUInt16LE(chunkDataStart + 14);
    } else if (chunkId === 'data') {
      const availableEnd = Math.min(buffer.length, chunkDataStart + chunkSize);
      pcmBuffer = buffer.subarray(chunkDataStart, availableEnd);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (paddedSize <= 0 && chunkId !== 'data') {
      break;
    }
    offset = chunkDataStart + paddedSize;
  }

  if (
    audioFormat !== 1 ||
    channels !== 1 ||
    bitsPerSample !== 16 ||
    !sampleRate ||
    !pcmBuffer ||
    pcmBuffer.length === 0
  ) {
    return null;
  }

  return {
    sampleRate,
    channels,
    bitsPerSample,
    pcmBuffer,
  };
}

/**
 * Reports Gnani.ai Vachana STT & TTS availability without exposing API keys.
 */
export function getVoiceProviderStatus(overrides = {}) {
  const stt = resolveSttConfig(overrides);
  const tts = resolveTtsConfig(overrides);
  const configured = Boolean(stt.apiKey);

  return {
    configured,
    sttConfigured: configured,
    ttsConfigured: configured,
    provider: 'gnani',
    sttTransport: stt.transport,
    sttModel: stt.model,
    sttSampleRate: stt.sampleRate,
    ttsModel: tts.model,
    ttsVoice: tts.voice,
    ttsSpeed: tts.speed,
    language: stt.defaultLanguage,
    maxAudioMb: env.sttMaxAudioMb,
    maxDurationSeconds: env.sttMaxDurationSeconds,
    reason: configured
      ? ''
      : 'GNANI_API_KEY is not configured on the server.',
  };
}

/**
 * Calls Gnani.ai Vachana Text-to-Speech REST API (`POST /api/v1/tts/inference`) using native fetch.
 * Returns raw audio bytes (WAV) without fabricating fallback audio or exposing credentials.
 */
export async function synthesizeSpeechWithGnani({
  text,
  voice,
  languageCode,
  speed,
  ttsOptions = {},
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Text is required for speech synthesis.', [
      { field: 'text', message: 'Text cannot be empty' },
    ]);
  }

  const config = resolveTtsConfig(ttsOptions);
  if (!config.apiKey) {
    throw new AppError(
      503,
      'VOICE_UNAVAILABLE',
      'Voice playback is currently unavailable because Gnani credentials are not configured on the server.'
    );
  }

  if (typeof config.fetchFn !== 'function') {
    throw new AppError(
      503,
      'VOICE_UNAVAILABLE',
      'Server runtime does not support outbound fetch requests for Text-to-Speech.'
    );
  }

  const targetVoice = String(voice || config.voice || 'Shivani').trim();
  const targetLanguage = String(languageCode || config.defaultLanguage || 'en-IN').trim();
  const targetSpeed =
    Number.isFinite(Number(speed)) && Number(speed) > 0 ? Number(speed) : config.speed;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  let response;
  try {
    response = await config.fetchFn(`${config.baseUrl}/api/v1/tts/inference`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key-ID': config.apiKey,
      },
      body: JSON.stringify({
        text: cleanText,
        voice: targetVoice,
        model: config.model,
        language: targetLanguage,
        speed: targetSpeed,
        audio_config: {
          sample_rate: config.sampleRate,
          encoding: 'linear_pcm',
          container: 'wav',
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AppError(
        504,
        'VOICE_TIMEOUT',
        'Voice synthesis timed out before Gnani TTS responded. Please try again.'
      );
    }
    throw new AppError(
      502,
      'VOICE_UPSTREAM_ERROR',
      'Unable to reach Gnani Text-to-Speech service right now. Please try again.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new AppError(
        429,
        'VOICE_PROVIDER_RATE_LIMITED',
        'Voice synthesis provider is temporarily rate-limited. Please wait a moment and try again.'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        502,
        'VOICE_UPSTREAM_ERROR',
        'Voice synthesis provider authentication failed. Contact your administrator.'
      );
    }
    throw new AppError(
      502,
      'VOICE_UPSTREAM_ERROR',
      'Voice synthesis service could not generate audio right now.'
    );
  }

  let audioBuffer;
  try {
    const ab = await response.arrayBuffer();
    audioBuffer = Buffer.from(ab);
  } catch {
    throw new AppError(
      502,
      'VOICE_UPSTREAM_ERROR',
      'Voice synthesis service returned an unreadable audio stream.'
    );
  }

  if (!audioBuffer || audioBuffer.length === 0) {
    throw new AppError(
      502,
      'VOICE_UPSTREAM_ERROR',
      'Voice synthesis service returned an empty audio response.'
    );
  }

  const contentType = (response.headers?.get?.('content-type') || 'audio/wav')
    .split(';')[0]
    .trim();

  return {
    audioBuffer,
    mimeType: contentType.startsWith('audio/') ? contentType : 'audio/wav',
    provider: 'gnani',
    model: config.model,
    voice: targetVoice,
    speed: targetSpeed,
    languageCode: targetLanguage,
  };
}

/**
 * Streams raw 16 kHz mono 16-bit LE PCM audio frames over Gnani.ai Vachana WebSocket STT
 * (`wss://api.vachana.ai/stt/v3/stream`) with `x-api-key-id`, `x-sample-rate`, `x-model`,
 * and `language_code` upgrade headers, then commits and collects final transcript segments.
 */
async function transcribeAudioStreamWithGnani({
  pcmBuffer,
  sampleRate,
  languageCode,
  durationSeconds,
  config,
}) {
  const WebSocketCtor = config.wsFactory
    ? config.wsFactory
    : (url, opts) => new globalThis.WebSocket(url, opts);

  if (!config.wsFactory && typeof globalThis.WebSocket !== 'function') {
    throw new AppError(
      503,
      'STT_UNAVAILABLE',
      'Server runtime does not support WebSocket streaming for Speech-to-Text.'
    );
  }

  const targetLanguage = String(languageCode || config.defaultLanguage || 'en-IN').trim();
  const headers = {
    'x-api-key-id': config.apiKey,
    language_code: targetLanguage,
    'x-sample-rate': String(sampleRate || config.sampleRate || 16_000),
    'x-model': config.model,
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    let opened = false;
    let streamingStarted = false;
    let commitSent = false;
    let requestId = null;
    let detectedLanguageCode = targetLanguage;
    const finalSegments = [];
    let latestInterim = '';

    let overallTimer = null;
    let readyFallbackTimer = null;
    let postCommitTimer = null;
    let ws = null;

    const cleanup = () => {
      if (overallTimer) clearTimeout(overallTimer);
      if (readyFallbackTimer) clearTimeout(readyFallbackTimer);
      if (postCommitTimer) clearTimeout(postCommitTimer);
      if (ws) {
        try {
          if (ws.readyState === 0 || ws.readyState === 1) {
            ws.close(1000, 'done');
          }
        } catch {
          // Ignore close errors
        }
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const transcript = (finalSegments.join(' ').trim() || latestInterim.trim()).trim();
      if (!transcript) {
        reject(
          new AppError(
            422,
            'STT_EMPTY_TRANSCRIPT',
            'No clear speech was detected in the recording. Please try speaking again or type your message.'
          )
        );
        return;
      }
      resolve({
        transcript,
        provider: 'gnani',
        model: config.model,
        languageCode: targetLanguage,
        detectedLanguageCode,
        durationSeconds: durationSeconds ?? null,
        requestId,
      });
    };

    const schedulePostCommitFinish = (delayMs = 2200) => {
      if (postCommitTimer) clearTimeout(postCommitTimer);
      postCommitTimer = setTimeout(() => {
        succeed();
      }, delayMs);
    };

    const startStreamingPcm = async () => {
      if (streamingStarted || settled || !ws) return;
      streamingStarted = true;
      if (readyFallbackTimer) {
        clearTimeout(readyFallbackTimer);
        readyFallbackTimer = null;
      }

      try {
        for (let offset = 0; offset < pcmBuffer.length; offset += config.chunkSize) {
          if (settled || ws.readyState !== 1) return;
          const slice = pcmBuffer.subarray(offset, offset + config.chunkSize);
          ws.send(slice);
          if (config.paceMs > 0 && offset + config.chunkSize < pcmBuffer.length) {
            await new Promise((r) => setTimeout(r, config.paceMs));
          }
        }

        if (settled || ws.readyState !== 1) return;
        commitSent = true;
        ws.send(JSON.stringify({ type: 'commit' }));
        schedulePostCommitFinish(2500);
      } catch {
        fail(
          new AppError(
            502,
            'STT_UPSTREAM_ERROR',
            'Unable to stream audio to Gnani Speech-to-Text service.'
          )
        );
      }
    };

    overallTimer = setTimeout(() => {
      fail(
        new AppError(
          504,
          'STT_TIMEOUT',
          'Voice transcription timed out before Gnani STT responded. Please try a shorter clip.'
        )
      );
    }, config.timeoutMs);

    try {
      ws = WebSocketCtor(config.wsUrl, { headers });
    } catch {
      fail(
        new AppError(
          502,
          'STT_UPSTREAM_ERROR',
          'Unable to establish WebSocket connection to Gnani Speech-to-Text service.'
        )
      );
      return;
    }

    const handleOpen = () => {
      opened = true;
      // Wait briefly for server's { type: 'connected' } event, or start streaming after 350ms
      readyFallbackTimer = setTimeout(() => {
        startStreamingPcm();
      }, 350);
    };

    const handleMessage = (event) => {
      const raw = typeof event === 'string' ? event : event?.data;
      if (typeof raw !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }

      if (msg?.request_id && !requestId) {
        requestId = String(msg.request_id);
      }
      if (msg?.detected_language_code) {
        detectedLanguageCode = String(msg.detected_language_code);
      }

      if (msg?.type === 'connected') {
        startStreamingPcm();
        return;
      }

      if (msg?.type === 'error' || msg?.success === false || msg?.error) {
        const status = Number(msg?.status || msg?.code || msg?.error?.status || 502);
        if (status === 429) {
          fail(
            new AppError(
              429,
              'STT_PROVIDER_RATE_LIMITED',
              'Speech-to-text provider is temporarily rate-limited. Please wait a moment and try again.'
            )
          );
          return;
        }
        if (status === 401 || status === 403) {
          fail(
            new AppError(
              502,
              'STT_UPSTREAM_ERROR',
              'Speech-to-text provider authentication failed. Contact your administrator.'
            )
          );
          return;
        }
        const safeMsg = sanitizeUpstreamMessage(
          msg?.message || msg?.error?.message || 'Speech-to-text streaming error',
          config.apiKey
        );
        fail(new AppError(502, 'STT_UPSTREAM_ERROR', safeMsg));
        return;
      }

      const rawText =
        typeof msg?.text === 'string'
          ? msg.text
          : typeof msg?.transcript === 'string'
            ? msg.transcript
            : '';
      const cleanText = rawText.trim();

      if (cleanText) {
        if (msg?.is_final === true || msg?.final === true) {
          finalSegments.push(cleanText);
          latestInterim = '';
          if (commitSent) {
            schedulePostCommitFinish(250);
          }
        } else {
          latestInterim = cleanText;
          if (commitSent) {
            schedulePostCommitFinish(1200);
          }
        }
      } else if (
        commitSent &&
        (msg?.type === 'commit_ack' || msg?.type === 'utterance_end' || msg?.is_final === true)
      ) {
        schedulePostCommitFinish(150);
      }
    };

    const handleError = () => {
      if (!opened) {
        fail(
          new AppError(
            502,
            'STT_UPSTREAM_ERROR',
            'Unable to connect to Gnani Speech-to-Text service. Check API credentials or network.'
          )
        );
      } else {
        fail(
          new AppError(
            502,
            'STT_UPSTREAM_ERROR',
            'Gnani Speech-to-Text WebSocket stream encountered an error.'
          )
        );
      }
    };

    const handleClose = (event) => {
      if (settled) return;
      const code = Number(event?.code ?? 1000);
      if (!opened || code === 1008 || code === 4001 || code === 4003) {
        fail(
          new AppError(
            502,
            'STT_UPSTREAM_ERROR',
            'Speech-to-text provider authentication or connection failed.'
          )
        );
        return;
      }
      succeed();
    };

    if (typeof ws.addEventListener === 'function') {
      ws.addEventListener('open', handleOpen);
      ws.addEventListener('message', handleMessage);
      ws.addEventListener('error', handleError);
      ws.addEventListener('close', handleClose);
    } else {
      ws.onopen = handleOpen;
      ws.onmessage = handleMessage;
      ws.onerror = handleError;
      ws.onclose = handleClose;
    }
  });
}

async function transcribeAudioRestWithGnani({
  buffer,
  filename,
  mimeType,
  languageCode,
  durationSeconds,
  config,
}) {
  if (typeof config.fetchFn !== 'function') {
    throw new AppError(
      503,
      'STT_UNAVAILABLE',
      'Server runtime does not support outbound fetch requests for Speech-to-Text.'
    );
  }

  const targetLanguage = String(languageCode || config.defaultLanguage || 'en-IN').trim();
  const form = new FormData();
  form.append('audio_file', new Blob([buffer], { type: mimeType }), filename);
  form.append('model', config.model);
  form.append('language_code', targetLanguage);
  if (config.model === 'prisma-v3.0' && config.format) {
    form.append('format', config.format);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);

  let response;
  try {
    response = await config.fetchFn(`${config.baseUrl}/stt/v3`, {
      method: 'POST',
      headers: {
        'X-API-Key-ID': config.apiKey,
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
      const sanitizedMsg = sanitizeUpstreamMessage(payload?.error?.message, config.apiKey);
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
    model: payload?.model || config.model,
    languageCode: targetLanguage,
    detectedLanguageCode: payload?.detected_language_code || targetLanguage,
    durationSeconds: durationSeconds ?? null,
    requestId: payload?.request_id || null,
  };
}

/**
 * Transcribes in-memory audio using Gnani.ai Vachana STT.
 * Uses WebSocket streaming (`wss://api.vachana.ai/stt/v3/stream` with 16kHz PCM) by default
 * for PCM WAV recordings (matching the Gnani Playground), and REST `POST /stt/v3` when
 * configured (`GNANI_STT_TRANSPORT=rest`) or when non-WAV audio containers are uploaded.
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
  const config = resolveSttConfig(sttOptions);

  if (!config.apiKey) {
    throw new AppError(
      503,
      'STT_UNAVAILABLE',
      'Voice transcription is currently unavailable because Gnani Speech-to-Text credentials are not configured on the server.'
    );
  }

  const pcmInfo = extractPcmFromWavBuffer(buffer);
  const preferStream =
    sttOptions.transport === 'stream' ||
    Boolean(config.wsFactory) ||
    (config.transport === 'stream' && !config.hasCustomFetchFn && Boolean(pcmInfo));

  if (preferStream && pcmInfo) {
    return transcribeAudioStreamWithGnani({
      pcmBuffer: pcmInfo.pcmBuffer,
      sampleRate: pcmInfo.sampleRate,
      languageCode,
      durationSeconds,
      config,
    });
  }

  return transcribeAudioRestWithGnani({
    buffer,
    filename,
    mimeType,
    languageCode,
    durationSeconds,
    config,
  });
}
