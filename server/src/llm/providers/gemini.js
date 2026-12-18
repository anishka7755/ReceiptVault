import { GoogleGenAI, Type, createPartFromBase64, createPartFromText } from '@google/genai';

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
  return {
    name: 'gemini',
    model,
    supportsImages: true,

    async extract({ systemPrompt, fewShot, userMessage, image, timeoutMs }) {
      if (!apiKey) {
        const err = new Error('GEMINI_API_KEY is not configured');
        err.kind = 'UNAVAILABLE';
        throw err;
      }

      const ai = new GoogleGenAI({ apiKey });
      const contents = [];
      for (const ex of fewShot) {
        contents.push({ role: 'user', parts: [createPartFromText(ex.user)] });
        contents.push({ role: 'model', parts: [createPartFromText(ex.assistant)] });
      }

      const userParts = [createPartFromText(userMessage)];
      if (image) {
        const base64 = Buffer.isBuffer(image.buffer)
          ? image.buffer.toString('base64')
          : image.base64;
        userParts.push(createPartFromBase64(base64, image.mimeType));
      }
      contents.push({ role: 'user', parts: userParts });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0,
            responseMimeType: 'application/json',
            responseSchema: RESPONSE_SCHEMA,
            abortSignal: controller.signal,
          },
        });
        return response?.text ?? '';
      } catch (err) {
        // The SDK hides an abort inside a plain error, so ask our own timer instead
        const { kind, status } = controller.signal.aborted
          ? { kind: 'TIMEOUT', status: null }
          : classifyError(err);
        const wrapped = new Error(err?.message || 'Gemini request failed');
        wrapped.kind = kind;
        wrapped.status = status;
        throw wrapped;
      } finally {
        clearTimeout(timer);
      }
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
