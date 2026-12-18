export function makeFakeExtraction(overrides = {}) {
  return {
    amount: 180,
    currency: 'INR',
    merchant: 'Blue Kettle Cafe',
    category_suggestion: 'Food',
    date_text: 'today',
    time_hint: null,
    payment_method: 'UPI',
    confidence: { amount: 0.9, merchant: 0.9, date: 0.9 },
    is_receipt_like: null,
    ...overrides,
  };
}

/** Tests may return one plain expense. The real model always returns a list. */
function toEnvelope(output) {
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    return output;
  }
  if (!parsed || typeof parsed !== 'object' || 'expenses' in parsed) return output;
  const { is_receipt_like = null, ...expense } = parsed;
  return JSON.stringify({ expenses: [{ source_text: null, ...expense }], is_receipt_like });
}

export function createFakeProvider({
  name = 'fake-gemini',
  model = 'fake-model',
  supportsImages = true,
  handler,
  onTranscribe = () => '{"transcript": ""}',
} = {}) {
  let calls = 0;
  return {
    name,
    model,
    supportsImages,
    get calls() {
      return calls;
    },
    async transcribe(args) {
      return onTranscribe(args);
    },
    async extract(args) {
      calls += 1;
      if (handler) {
        return toEnvelope(await handler(args, calls));
      }
      return toEnvelope(JSON.stringify(makeFakeExtraction()));
    },
  };
}
