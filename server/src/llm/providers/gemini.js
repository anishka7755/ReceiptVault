import { GoogleGenAI, Type, createPartFromBase64, createPartFromText } from '@google/genai';
import { TRANSCRIBE_PROMPT } from '../prompts/transcribe.js';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_BACKUP_MODELS = 'gemini-3.1-flash-lite,gemini-3.5-flash-lite';

const nullable = (type) => ({ type, nullable: true });
const object = (properties) => ({
  type: Type.OBJECT,
  properties,
  required: Object.keys(properties),
});
// Steers the model towards the right shape. Zod is still the gate.
const RESPONSE_SCHEMA = object({
  expenses: {
    type: Type.ARRAY,
    items: object({
      source_text: nullable(Type.STRING),
      amount: nullable(Type.NUMBER),
      currency: nullable(Type.STRING),
      merchant: nullable(Type.STRING),
      category_suggestion: nullable(Type.STRING),
      date_text: nullable(Type.STRING),
      time_hint: nullable(Type.STRING),
      payment_method: { ...nullable(Type.STRING), enum: ['UPI', 'card', 'cash'] },
      confidence: object({
        amount: nullable(Type.NUMBER),
        merchant: nullable(Type.NUMBER),
        date: nullable(Type.NUMBER),
      }),
    }),
  },
  is_receipt_like: nullable(Type.BOOLEAN),
});

function classifyError(err) {
  if (err?.name === 'AbortError' || err?.code === 'ETIMEDOUT') {
    return { kind: 'TIMEOUT', status: null };
  }
  // This SDK version gives the HTTP status only inside the message
  const inMessage = Number(err?.message?.match(/got status: (\d{3})/)?.[1]) || null;
  const status = err?.status ?? err?.statusCode ?? err?.response?.status ?? inMessage;
  if (status === 429) {
    return { kind: 'RATE_LIMIT', status: 429 };
  }
  if (typeof status === 'number' && status >= 500) {
    return { kind: 'SERVER_ERROR', status };
  }
  if (typeof status === 'number' && status >= 400) {
    return { kind: 'CLIENT_ERROR', status };
  }
  return { kind: 'NETWORK', status: null };
}

export function createGeminiProvider({
  apiKey = process.env.GEMINI_API_KEY,
  model = process.env.GEMINI_MODEL || DEFAULT_MODEL,
} = {}) {
  async function generate(contents, config, timeoutMs) {
    if (!apiKey) {
      throw Object.assign(new Error('GEMINI_API_KEY is not configured'), { kind: 'UNAVAILABLE' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await new GoogleGenAI({ apiKey }).models.generateContent({
        model,
        contents,
        config: {
          ...config,
          temperature: 0,
          responseMimeType: 'application/json',
          abortSignal: controller.signal,
        },
      });
      return response?.text ?? '';
    } catch (err) {
      // The SDK hides an abort inside a plain error, so ask our own timer instead
      const { kind, status } = controller.signal.aborted
        ? { kind: 'TIMEOUT', status: null }
        : classifyError(err);
      throw Object.assign(new Error(err?.message || 'Gemini request failed'), { kind, status });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: 'gemini',
    model,
    supportsImages: true,

    extract({ systemPrompt, fewShot, userMessage, image, timeoutMs }) {
      const contents = fewShot.flatMap((example) => [
        { role: 'user', parts: [createPartFromText(example.user)] },
        { role: 'model', parts: [createPartFromText(example.assistant)] },
      ]);
      const parts = [createPartFromText(userMessage)];
      if (image) {
        parts.push(createPartFromBase64(image.buffer.toString('base64'), image.mimeType));
      }
      contents.push({ role: 'user', parts });
      const config = { systemInstruction: systemPrompt, responseSchema: RESPONSE_SCHEMA };
      return generate(contents, config, timeoutMs);
    },

    transcribe({ audio, timeoutMs }) {
      const parts = [
        createPartFromText(TRANSCRIBE_PROMPT),
        createPartFromBase64(audio.toString('base64'), 'audio/wav'),
      ];
      const config = { responseSchema: object({ transcript: { type: Type.STRING } }) };
      return generate([{ role: 'user', parts }], config, timeoutMs);
    },
  };
}

/** More models for when the first is overloaded. They read photos and PDFs too. */
export function createBackupGeminiProviders() {
  const main = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const models = (process.env.GEMINI_BACKUP_MODELS || DEFAULT_BACKUP_MODELS).split(',');
  return models
    .map((model) => model.trim())
    .filter((model) => model && model !== main)
    .map((model) => createGeminiProvider({ model }));
}
