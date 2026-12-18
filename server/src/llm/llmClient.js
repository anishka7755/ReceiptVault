import { parseExtraction } from './schema.js';
import { buildPromptParts } from './prompts/v2.js';
import { createBackupGeminiProviders, createGeminiProvider } from './providers/gemini.js';
import { createGroqProvider } from './providers/groq.js';

const RETRYABLE_KINDS = new Set(['TIMEOUT', 'SERVER_ERROR', 'NETWORK']);
// With a backup ready, a slow first model is not worth a long wait.
const FIRST_TRY_TIMEOUT_MS = 10000;
const REST_MS = 5 * 60 * 1000;

async function attemptProvider(provider, promptArgs, timeoutMs, allowRetry) {
  const maxAttempts = allowRetry ? 2 : 1;
  let errorKind = 'NETWORK';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const parsed = parseExtraction(await provider.extract({ ...promptArgs, timeoutMs }));
      return parsed.ok ? parsed : { ok: false, errorKind: 'INVALID_OUTPUT' };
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

  return {
    async extract({ note = null, image = null, categories = [] }) {
      const start = Date.now();
      const { promptVersion, ...promptParts } = buildPromptParts({ note, categories });
      const buildMeta = (provider) => ({
        provider: provider.name,
        model: provider.model,
        prompt_version: promptVersion,
        latency_ms: Date.now() - start,
      });

      const isResting = Date.now() < restUntil;
      const models = isResting ? [...others, first] : [first, ...others];
      const steps = models.map((provider, index) => {
        const hasMore = index < models.length - 1;
        return {
          provider,
          ms: hasMore ? Math.min(limit, FIRST_TRY_TIMEOUT_MS) : limit,
          retry: models.length === 1,
        };
      });
      if (!image && textOnly) steps.push({ provider: textOnly, ms: limit, retry: false });

      let reason = 'AI_UNAVAILABLE';
      for (const { provider, ms, retry } of steps) {
        const result = await attemptProvider(provider, { ...promptParts, image }, ms, retry);
        if (result.ok) {
          return { ok: true, data: result.data, reason: null, meta: buildMeta(provider) };
        }
        if (provider === first && RETRYABLE_KINDS.has(result.errorKind)) {
          restUntil = Date.now() + REST_MS;
        }
        if (process.env.NODE_ENV !== 'test') {
          console.warn(`AI: ${provider.name} ${provider.model} failed (${result.errorKind})`);
        }
        if (result.errorKind === 'INVALID_OUTPUT') reason = 'INVALID_OUTPUT';
      }
      return { ok: false, data: null, reason, meta: buildMeta(steps.at(-1).provider) };
    },
  };
}
