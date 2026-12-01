const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

function classifyStatus(status) {
  if (status === 429) return 'RATE_LIMIT';
  if (status >= 500) return 'SERVER_ERROR';
  if (status >= 400) return 'CLIENT_ERROR';
  return 'NETWORK';
}

export function createGroqProvider({
  apiKey = process.env.GROQ_API_KEY,
  model = process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
} = {}) {
  return {
    name: 'groq',
    model,
    supportsImages: false,

    async extract({ systemPrompt, fewShot, userMessage, image, timeoutMs }) {
      if (image) {
        const err = new Error('Groq fallback does not support images');
        err.kind = 'UNSUPPORTED_IMAGE';
        throw err;
      }
      if (!apiKey) {
        const err = new Error('GROQ_API_KEY is not configured');
        err.kind = 'UNAVAILABLE';
        throw err;
      }

      const messages = [{ role: 'system', content: systemPrompt }];
      for (const ex of fewShot) {
        messages.push({ role: 'user', content: ex.user });
        messages.push({ role: 'assistant', content: ex.assistant });
      }
      messages.push({ role: 'user', content: userMessage });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetch(GROQ_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const err = new Error(`Groq HTTP ${res.status}`);
          err.kind = classifyStatus(res.status);
          err.status = res.status;
          throw err;
        }

        const data = await res.json();
        return data?.choices?.[0]?.message?.content ?? '';
      } catch (err) {
        if (err.kind) throw err;
        const wrapped = new Error(err?.message || 'Groq request failed');
        wrapped.kind = err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK';
        wrapped.status = null;
        throw wrapped;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
