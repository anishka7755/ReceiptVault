import { parseExtraction } from './schema.js';
import { buildPromptParts } from './prompts/v1.js';
import { createGeminiProvider } from './providers/gemini.js';
import { createGroqProvider } from './providers/groq.js';

const RETRYABLE_KINDS = new Set(['TIMEOUT', 'SERVER_ERROR', 'NETWORK']);

async function attemptProvider(provider, promptArgs, timeoutMs, allowRetry) {
  const maxAttempts = allowRetry ? 2 : 1;
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const rawText = await provider.extract({ ...promptArgs, timeoutMs });
      const parsed = parseExtraction(rawText);
      if (parsed.ok) {
        return { ok: true, data: parsed.data, errorKind: null };
      }
      return { ok: false, data: null, errorKind: 'INVALID_OUTPUT' };
    } catch (err) {
      lastError = err;
      if (!allowRetry || !RETRYABLE_KINDS.has(err?.kind) || attempt === maxAttempts) {
        break;
      }
    }
  }

  return {
    ok: false,
    data: null,
    errorKind: lastError?.kind || 'NETWORK',
  };
}

export function createLlmClient({
  primary = createGeminiProvider(),
  fallback = createGroqProvider(),
  timeoutMs = Number(process.env.LLM_TIMEOUT_MS || 20000),
} = {}) {
  return {
    async extract({ note = null, image = null, categories = [] }) {
      const start = Date.now();
      const promptParts = buildPromptParts({ note, categories });
      const promptArgs = { ...promptParts, image };

      // Primary provider: 1 retry on timeout, 5xx, or network error; no retry on 429 or invalid output.
      const primaryRes = await attemptProvider(primary, promptArgs, timeoutMs, true);
      if (primaryRes.ok) {
        return {
          ok: true,
          data: primaryRes.data,
          reason: null,
          meta: {
            provider: primary.name,
            model: primary.model,
            prompt_version: promptParts.promptVersion,
            latency_ms: Date.now() - start,
          },
        };
      }

      // Text-only fallback once. Images never go to the text fallback.
      const canFallback = !image && fallback && !fallback.supportsImages;
      if (canFallback) {
        const fallbackRes = await attemptProvider(
          fallback,
          { ...promptParts, image: null },
          timeoutMs,
          false,
        );
        if (fallbackRes.ok) {
          return {
            ok: true,
            data: fallbackRes.data,
            reason: null,
            meta: {
              provider: fallback.name,
              model: fallback.model,
              prompt_version: promptParts.promptVersion,
              latency_ms: Date.now() - start,
            },
          };
        }

        const reason =
          primaryRes.errorKind === 'INVALID_OUTPUT' ||
          fallbackRes.errorKind === 'INVALID_OUTPUT'
            ? 'INVALID_OUTPUT'
            : 'AI_UNAVAILABLE';

        return {
          ok: false,
          data: null,
          reason,
          meta: {
            provider: fallback.name,
            model: fallback.model,
            prompt_version: promptParts.promptVersion,
            latency_ms: Date.now() - start,
          },
        };
      }

      const reason =
        primaryRes.errorKind === 'INVALID_OUTPUT' ? 'INVALID_OUTPUT' : 'AI_UNAVAILABLE';

      return {
        ok: false,
        data: null,
        reason,
        meta: {
          provider: primary.name,
          model: primary.model,
          prompt_version: promptParts.promptVersion,
          latency_ms: Date.now() - start,
        },
      };
    },
  };
}

let defaultClient = null;
export function extractExpense(input) {
  if (!defaultClient) {
    defaultClient = createLlmClient();
  }
  return defaultClient.extract(input);
}
