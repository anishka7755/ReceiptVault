import { GoogleGenAI, createPartFromBase64, createPartFromText } from '@google/genai';

function classifyError(err) {
  if (err?.name === 'AbortError' || err?.code === 'ETIMEDOUT') {
    return { kind: 'TIMEOUT', status: null };
  }
  const status = err?.status ?? err?.statusCode ?? err?.response?.status ?? null;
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
  model = process.env.GEMINI_MODEL || 'gemini-2.0-flash-lite',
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
            abortSignal: controller.signal,
          },
        });
        return response?.text ?? '';
      } catch (err) {
        const { kind, status } = classifyError(err);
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
