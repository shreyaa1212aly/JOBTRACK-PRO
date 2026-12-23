import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function resolveGeminiConfig(overrides = {}) {
  const apiKey =
    overrides.apiKey !== undefined
      ? String(overrides.apiKey || '').trim()
      : process.env.GEMINI_API_KEY !== undefined
        ? String(process.env.GEMINI_API_KEY || '').trim()
        : env.geminiApiKey;

  const model =
    overrides.model !== undefined
      ? String(overrides.model || '').trim()
      : process.env.AI_MODEL !== undefined && process.env.AI_MODEL.trim() !== ''
        ? process.env.AI_MODEL.trim()
        : env.aiModel;

  const parsedTimeout = Number(overrides.timeoutMs ?? env.aiTimeoutMs);
  const timeoutMs = Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 25_000;

  const parsedMaxTokens = Number(overrides.maxOutputTokens ?? env.aiMaxOutputTokens);
  const maxOutputTokens =
    Number.isInteger(parsedMaxTokens) && parsedMaxTokens > 0 ? parsedMaxTokens : 700;

  const fetchFn = typeof overrides.fetchFn === 'function' ? overrides.fetchFn : globalThis.fetch;

  return {
    apiKey,
    model: model || 'gemini-3.5-flash-lite',
    timeoutMs,
    maxOutputTokens,
    fetchFn,
  };
}

function extractGeminiText(payload) {
  const candidates = payload?.candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    const blockReason = payload?.promptFeedback?.blockReason;
    if (blockReason) {
      throw new AppError(
        422,
        'AI_CONTENT_BLOCKED',
        'The request could not be answered due to safety guidelines. Try rephrasing your question.'
      );
    }
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI Career Copilot returned an empty response. Please try again.'
    );
  }

  const firstCandidate = candidates[0];
  if (firstCandidate?.finishReason === 'SAFETY') {
    throw new AppError(
      422,
      'AI_CONTENT_BLOCKED',
      'The response was blocked by safety filters. Try rephrasing your question.'
    );
  }

  const parts = firstCandidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('')
        .trim()
    : '';

  if (!text) {
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI Career Copilot returned an empty response. Please try again.'
    );
  }

  return text;
}

/**
 * Calls Google's official Gemini REST API (`generateContent`) using native fetch.
 * Never logs or exposes API keys, prompts, or raw upstream error bodies.
 *
 * @param {object} params
 * @param {string} params.systemInstruction
 * @param {Array<{ role: 'user' | 'model', parts: Array<{ text: string }> }>} params.contents
 * @param {object} [params.providerOptions]
 */
export async function generateGeminiResponse({
  systemInstruction,
  contents,
  providerOptions = {},
}) {
  const { apiKey, model, timeoutMs, maxOutputTokens, fetchFn } =
    resolveGeminiConfig(providerOptions);

  if (!apiKey) {
    throw new AppError(
      503,
      'AI_UNAVAILABLE',
      'AI Career Copilot is currently unavailable because GEMINI_API_KEY is not configured.'
    );
  }

  if (typeof fetchFn !== 'function') {
    throw new AppError(500, 'INTERNAL_ERROR', 'Fetch implementation is unavailable');
  }

  const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('AI_REQUEST_TIMEOUT'));
  }, timeoutMs);

  let response;
  try {
    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens,
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AppError(
        504,
        'AI_TIMEOUT',
        'AI Career Copilot request timed out. Please try again.'
      );
    }
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'Unable to reach the AI provider right now. Please try again later.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new AppError(
        429,
        'RATE_LIMITED',
        'AI provider rate limit reached. Please wait a moment before trying again.'
      );
    }
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI Career Copilot could not generate a response right now.'
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI Career Copilot received an invalid response from the AI provider.'
    );
  }

  const reply = extractGeminiText(data);
  return {
    reply,
    provider: 'gemini',
    model,
  };
}
