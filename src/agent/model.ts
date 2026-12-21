import { createOpenAICompatible } from '@ai-sdk/openai-compatible';

// REQ:M4
export const TOKENLAB_BASE_URL =
  process.env.TOKENLAB_BASE_URL || 'https://api.tokenlab.amd.com/v1';

export const PRIMARY_GENIE_MODEL = process.env.GENIE_MODEL || 'Qwen4-35B-A3B';
export const FALLBACK_GENIE_MODEL =
  process.env.GENIE_FALLBACK_MODEL || 'Gemma-4-31B-IT';
export const DECISION_MODEL = process.env.DECISION_MODEL || 'd3-flash';
export const DECISION_FALLBACK_MODEL =
  process.env.DECISION_FALLBACK_MODEL || 'Clef';

export function isTokenLabConfigured(): boolean {
  const key = process.env.TOKENLAB_API_KEY;
  return Boolean(key && key.trim().length > 8 && !key.includes('your-tokenlab'));
}

export function getTokenLabProvider() {
  const apiKey = process.env.TOKENLAB_API_KEY || '';
  return createOpenAICompatible({
    name: 'tokenlab',
    baseURL: TOKENLAB_BASE_URL,
    apiKey,
  });
}

export function getGenieLanguageModel(useFallback = false) {
  const provider = getTokenLabProvider();
  const modelId = useFallback ? FALLBACK_GENIE_MODEL : PRIMARY_GENIE_MODEL;
  return {
    modelId,
    model: provider.chatModel(modelId),
  };
}

export function isRetryableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|500|502|503|504|timeout|rate limit|capacity|overloaded|econnreset)\b/i.test(
    msg,
  );
}
