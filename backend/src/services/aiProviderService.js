import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

function resolveGeminiConfig(overrides = {}) {
  const provider =
    overrides.provider !== undefined
      ? String(overrides.provider || '').trim().toLowerCase()
      : process.env.AI_PROVIDER !== undefined && process.env.AI_PROVIDER.trim() !== ''
        ? process.env.AI_PROVIDER.trim().toLowerCase()
        : env.aiProvider;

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
    provider: provider || 'gemini',
    apiKey,
    model: model || 'gemini-3.5-flash-lite',
    timeoutMs,
    maxOutputTokens,
    fetchFn,
  };
}

/**
 * Reports whether the configured AI provider is ready without exposing secrets.
 *
 * @param {object} [overrides]
 * @returns {{ configured: boolean, provider: string, model: string, reason: string }}
 */
export function getAiProviderStatus(overrides = {}) {
  const { provider, apiKey, model } = resolveGeminiConfig(overrides);
  if (provider !== 'gemini') {
    return {
      configured: false,
      provider,
      model,
      reason: `Unsupported AI_PROVIDER "${provider}". Set AI_PROVIDER=gemini.`,
    };
  }
  if (!apiKey) {
    return {
      configured: false,
      provider,
      model,
      reason: 'GEMINI_API_KEY is not configured on the server.',
    };
  }
  return {
    configured: true,
    provider,
    model,
    reason: '',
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
  generationConfig = {},
}) {
  const { provider, apiKey, model, timeoutMs, maxOutputTokens, fetchFn } =
    resolveGeminiConfig(providerOptions);

  if (provider !== 'gemini') {
    throw new AppError(
      503,
      'AI_UNAVAILABLE',
      `Configured AI_PROVIDER "${provider}" is unsupported. Configure AI_PROVIDER=gemini.`
    );
  }

  if (!apiKey) {
    throw new AppError(
      503,
      'AI_UNAVAILABLE',
      'AI service is currently unavailable because GEMINI_API_KEY is not configured.'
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
          ...generationConfig,
        },
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError' || controller.signal.aborted) {
      throw new AppError(
        504,
        'AI_TIMEOUT',
        'AI request timed out. Please try again.'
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
    if (env.nodeEnv !== 'test') {
      console.error(`[aiProviderService] Gemini upstream HTTP ${response.status}`);
    }
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI provider could not generate a response right now.'
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new AppError(
      502,
      'AI_UPSTREAM_ERROR',
      'AI provider returned an invalid JSON payload.'
    );
  }

  const reply = extractGeminiText(data);
  return {
    reply,
    provider: 'gemini',
    model,
  };
}

function stripJsonCodeFences(rawText) {
  const trimmed = String(rawText || '').trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fenced) {
    return fenced[1].trim();
  }
  return trimmed;
}

/**
 * Generates a structured JSON response from Gemini and validates it against a Zod schema.
 * Never fabricates fallback objects if parsing or validation fails.
 *
 * @template T
 * @param {object} params
 * @param {string} params.systemInstruction
 * @param {Array<{ role: 'user' | 'model', parts: Array<{ text: string }> }>} params.contents
 * @param {import('zod').ZodType<T>} params.schema
 * @param {number} [params.temperature]
 * @param {number} [params.maxOutputTokens]
 * @param {object} [params.providerOptions]
 * @returns {Promise<{ data: T, provider: string, model: string }>}
 */
export async function generateGeminiJsonResponse({
  systemInstruction,
  contents,
  schema,
  temperature = 0.3,
  maxOutputTokens = 1400,
  providerOptions = {},
}) {
  const result = await generateGeminiResponse({
    systemInstruction,
    contents,
    providerOptions: {
      maxOutputTokens,
      ...providerOptions,
    },
    generationConfig: {
      temperature,
      responseMimeType: 'application/json',
    },
  });

  const cleaned = stripJsonCodeFences(result.reply);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'AI returned an unreadable structured response. Please try again.'
    );
  }

  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'AI returned an incomplete structured response. Please try again.'
    );
  }

  return {
    data: validated.data,
    provider: result.provider,
    model: result.model,
  };
}
