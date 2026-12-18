import { parseExtraction, parseTranscript } from './schema.js';
import { buildPromptParts } from './prompts/v2.js';
import { createBackupGeminiProviders, createGeminiProvider } from './providers/gemini.js';
import { createGroqProvider } from './providers/groq.js';

const RETRYABLE_KINDS = new Set(['TIMEOUT', 'SERVER_ERROR', 'NETWORK']);
// With a backup ready, a slow first model is not worth a long wait.
const FIRST_TRY_TIMEOUT_MS = 10000;
const REST_MS = 5 * 60 * 1000;

/** Runs one job on one provider. `ask` returns { ok, data } or throws an error with a kind. */
async function attempt(ask, allowRetry) {
  const maxAttempts = allowRetry ? 2 : 1;
  let errorKind = 'NETWORK';
  for (let tries = 1; tries <= maxAttempts; tries += 1) {
    try {
      const result = await ask();
      return result.ok ? result : { ok: false, errorKind: 'INVALID_OUTPUT' };
    } catch (err) {
      errorKind = err?.kind || 'NETWORK';
      if (!RETRYABLE_KINDS.has(errorKind)) break;
    }
  }
  return { ok: false, errorKind };
}

/**
 * Tries the main model, then the backup models, then the text-only fallback.
 * `image` is a photo or a PDF: { buffer, mimeType }. It never goes to the text fallback.
 */
export function createLlmClient({ primary, backups, fallback, timeoutMs } = {}) {
  // Tests pass their own providers, and then a real one must never be added by default.
  const first = primary ?? createGeminiProvider();
  const others = backups ?? (primary ? [] : createBackupGeminiProviders());
  const textOnly = fallback ?? (primary ? null : createGroqProvider());
  const limit = timeoutMs ?? Number(process.env.LLM_TIMEOUT_MS || 20000);

  // When the main model just failed, the backups go first for a while, so nobody waits for it
  let restUntil = 0;

  function orderModels() {
    const models = Date.now() < restUntil ? [...others, first] : [first, ...others];
    return models.map((provider, index) => ({
      provider,
      ms: index < models.length - 1 ? Math.min(limit, FIRST_TRY_TIMEOUT_MS) : limit,
      retry: models.length === 1,
    }));
  }

  /** Tries each step in turn. Returns the first good answer, or why none was good. */
  async function runSteps(steps, ask) {
    let reason = 'AI_UNAVAILABLE';
    for (const { provider, ms, retry } of steps) {
      const result = await attempt(() => ask(provider, ms), retry);
      if (result.ok) return { ok: true, data: result.data, reason: null, provider };
      if (provider === first && RETRYABLE_KINDS.has(result.errorKind)) {
        restUntil = Date.now() + REST_MS;
      }
      if (process.env.NODE_ENV !== 'test') {
        console.warn(`AI: ${provider.name} ${provider.model} failed (${result.errorKind})`);
      }
      if (result.errorKind === 'INVALID_OUTPUT') reason = 'INVALID_OUTPUT';
    }
    return { ok: false, data: null, reason, provider: steps.at(-1).provider };
  }

  return {
    async extract({ note = null, image = null, categories = [] }) {
      const start = Date.now();
      const { promptVersion, ...promptParts } = buildPromptParts({ note, categories });
      const steps = orderModels();
      if (!image && textOnly) steps.push({ provider: textOnly, ms: limit, retry: false });

      const { provider, ...result } = await runSteps(steps, async (model, timeoutMs) =>
        parseExtraction(await model.extract({ ...promptParts, image, timeoutMs })),
      );
      return {
        ...result,
        meta: {
          provider: provider.name,
          model: provider.model,
          prompt_version: promptVersion,
          latency_ms: Date.now() - start,
        },
      };
    },

    /** The words of a voice note ('' if there are none), or null if no model answered. */
    async transcribe(audio) {
      const result = await runSteps(orderModels(), async (model, timeoutMs) => {
        const data = parseTranscript(await model.transcribe({ audio, timeoutMs }));
        return { ok: data !== null, data };
      });
      return result.ok ? result.data : null;
    },
  };
}
