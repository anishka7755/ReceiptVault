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

export function createFakeProvider({
  name = 'fake-gemini',
  model = 'fake-model',
  supportsImages = true,
  handler,
} = {}) {
  let calls = 0;
  return {
    name,
    model,
    supportsImages,
    get calls() {
      return calls;
    },
    async extract(args) {
      calls += 1;
      if (handler) {
        return handler(args, calls);
      }
      return JSON.stringify(makeFakeExtraction());
    },
  };
}
