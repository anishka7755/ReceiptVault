import { describe, expect, it } from 'vitest';
import { parseExtraction } from '../src/llm/schema.js';
import { createLlmClient } from '../src/llm/llmClient.js';
import { createFakeProvider, makeFakeExtraction } from '../src/llm/fakeLlm.js';
import { buildPromptParts, FEW_SHOT_EXAMPLES } from '../src/llm/prompts/v2.js';

/** The model's answer for one expense. */
const envelope = (changes = {}) => {
  const { is_receipt_like, ...expense } = makeFakeExtraction(changes);
  return { expenses: [{ source_text: null, ...expense }], is_receipt_like };
};

describe('LLM schema and prompt v2', () => {
  it('validates all 6 few-shot examples including negative and null amounts', () => {
    for (const ex of FEW_SHOT_EXAMPLES) {
      const parsed = parseExtraction(ex.output);
      expect(parsed.ok).toBe(true);
    }
  });

  it('allows zero and negative amounts so intake rules can flag them', () => {
    expect(parseExtraction(envelope({ amount: 0 })).ok).toBe(true);
    expect(parseExtraction(envelope({ amount: -120 })).ok).toBe(true);
  });

  it('rejects extra keys, missing keys, invalid payment_method, and bad confidence', () => {
    expect(parseExtraction(envelope()).ok).toBe(true);
    expect(parseExtraction({ expenses: [], is_receipt_like: false }).ok).toBe(true);
    expect(parseExtraction({ ...envelope(), extra: 1 }).ok).toBe(false);
    const missing = envelope();
    delete missing.expenses[0].merchant;
    expect(parseExtraction(missing).ok).toBe(false);
    expect(parseExtraction(envelope({ payment_method: 'crypto' })).ok).toBe(false);
    const tooSure = { amount: 1.5, merchant: 0.5, date: 0.5 };
    expect(parseExtraction(envelope({ confidence: tooSure })).ok).toBe(false);
    const tooMany = { ...envelope(), expenses: Array(21).fill(envelope().expenses[0]) };
    expect(parseExtraction(tooMany).ok).toBe(false);
    expect(parseExtraction('not json').ok).toBe(false);
  });

  it('builds prompt v2 with JSON-encoded note and categories', () => {
    const parts = buildPromptParts({
      note: 'spent 50 on tea',
      categories: ['Food', 'Transport'],
    });
    expect(parts.promptVersion).toBe('v2');
    expect(parts.systemPrompt).toContain('["Food","Transport"]');
    expect(parts.userMessage).toBe('NOTE: "spent 50 on tea"');
    expect(parts.fewShot).toHaveLength(6);
  });
});

describe('llmClient retry and fallback behavior', () => {
  it('records provider, model, prompt_version, and latency_ms on success', async () => {
    const primary = createFakeProvider({ name: 'gemini', model: 'gemini-2.0-flash-lite' });
    const fallback = createFakeProvider({
      name: 'groq',
      model: 'llama-3.1-8b-instant',
      supportsImages: false,
    });
    const client = createLlmClient({ primary, fallback, timeoutMs: 1000 });

    const res = await client.extract({ note: 'lunch 180 today', categories: ['Food'] });
    expect(res.ok).toBe(true);
    expect(res.reason).toBeNull();
    expect(res.meta.provider).toBe('gemini');
    expect(res.meta.model).toBe('gemini-2.0-flash-lite');
    expect(res.meta.prompt_version).toBe('v2');
    expect(typeof res.meta.latency_ms).toBe('number');
    expect(primary.calls).toBe(1);
    expect(fallback.calls).toBe(0);
  });

  it('retries primary once on timeout, 5xx, or network error', async () => {
    for (const kind of ['TIMEOUT', 'SERVER_ERROR', 'NETWORK']) {
      const primary = createFakeProvider({
        handler: (_args, call) => {
          if (call === 1) {
            const err = new Error(kind);
            err.kind = kind;
            throw err;
          }
          return JSON.stringify(makeFakeExtraction());
        },
      });
      const fallback = createFakeProvider({ supportsImages: false });
      const client = createLlmClient({ primary, fallback, timeoutMs: 1000 });

      const res = await client.extract({ note: 'coffee 180 today' });
      expect(res.ok).toBe(true);
      expect(primary.calls).toBe(2);
      expect(fallback.calls).toBe(0);
    }
  });

  it('does not retry on 429 and falls back to text-only Groq once', async () => {
    const primary = createFakeProvider({
      name: 'gemini',
      handler: () => {
        const err = new Error('rate limited');
        err.kind = 'RATE_LIMIT';
        err.status = 429;
        throw err;
      },
    });
    const fallback = createFakeProvider({
      name: 'groq',
      model: 'llama-3.1-8b-instant',
      supportsImages: false,
    });
    const client = createLlmClient({ primary, fallback, timeoutMs: 1000 });

    const res = await client.extract({ note: 'coffee 180 today' });
    expect(res.ok).toBe(true);
    expect(primary.calls).toBe(1);
    expect(fallback.calls).toBe(1);
    expect(res.meta.provider).toBe('groq');
  });

  it('does not retry invalid output and falls back to text-only Groq once', async () => {
    const primary = createFakeProvider({
      name: 'gemini',
      handler: () => '{"amount": "bad"}',
    });
    const fallback = createFakeProvider({
      name: 'groq',
      supportsImages: false,
    });
    const client = createLlmClient({ primary, fallback, timeoutMs: 1000 });

    const res = await client.extract({ note: 'coffee 180 today' });
    expect(res.ok).toBe(true);
    expect(primary.calls).toBe(1);
    expect(fallback.calls).toBe(1);
  });

  it('never sends images to the text fallback', async () => {
    const primary = createFakeProvider({
      name: 'gemini',
      handler: () => {
        const err = new Error('429');
        err.kind = 'RATE_LIMIT';
        throw err;
      },
    });
    const fallback = createFakeProvider({ name: 'groq', supportsImages: false });
    const client = createLlmClient({ primary, fallback, timeoutMs: 1000 });

    const res = await client.extract({
      note: null,
      image: { buffer: Buffer.from('fake'), mimeType: 'image/jpeg' },
    });
    expect(res.ok).toBe(false);
    expect(res.reason).toBe('AI_UNAVAILABLE');
    expect(fallback.calls).toBe(0);
  });

  it('returns AI_UNAVAILABLE when all providers fail, and INVALID_OUTPUT when schema fails', async () => {
    const failingPrimary = createFakeProvider({
      handler: () => {
        const err = new Error('down');
        err.kind = 'SERVER_ERROR';
        throw err;
      },
    });
    const failingFallback = createFakeProvider({
      supportsImages: false,
      handler: () => {
        const err = new Error('down');
        err.kind = 'NETWORK';
        throw err;
      },
    });

    const client1 = createLlmClient({ primary: failingPrimary, fallback: failingFallback });
    const res1 = await client1.extract({ note: 'tea 20' });
    expect(res1.ok).toBe(false);
    expect(res1.reason).toBe('AI_UNAVAILABLE');
    expect(failingPrimary.calls).toBe(2);
    expect(failingFallback.calls).toBe(1);

    const badPrimary = createFakeProvider({ handler: () => '{"wrong": 1}' });
    const badFallback = createFakeProvider({ supportsImages: false, handler: () => 'not json' });
    const client2 = createLlmClient({ primary: badPrimary, fallback: badFallback });
    const res2 = await client2.extract({ note: 'tea 20' });
    expect(res2.ok).toBe(false);
    expect(res2.reason).toBe('INVALID_OUTPUT');
  });
});
