import { z } from 'zod';

const field = (s) => s.nullable();

const ExtractedExpense = z.strictObject({
  source_text: field(z.string().max(1000)),
  amount: field(z.number().finite()),
  currency: field(z.string().max(8)),
  merchant: field(z.string().max(120)),
  category_suggestion: field(z.string().max(60)),
  date_text: field(z.string().max(60)),
  time_hint: field(z.string().max(30)),
  payment_method: field(z.enum(['UPI', 'card', 'cash'])),
  confidence: z.strictObject({
    amount: field(z.number().min(0).max(1)),
    merchant: field(z.number().min(0).max(1)),
    date: field(z.number().min(0).max(1)),
  }),
});

/** One message or file can hold several expenses. */
export const Extraction = z.strictObject({
  expenses: z.array(ExtractedExpense).max(20),
  is_receipt_like: field(z.boolean()),
});

const Transcript = z.strictObject({ transcript: z.string().max(4000) });

/** The text of a transcription answer, or null if the answer has the wrong shape. */
export function parseTranscript(raw) {
  try {
    return Transcript.parse(JSON.parse(raw)).transcript.trim();
  } catch {
    return null;
  }
}

/**
 * Parse raw model output (JSON string or object) and validate against Extraction.
 * Returns { ok: true, data } or { ok: false, error }.
 */
export function parseExtraction(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch (err) {
      return { ok: false, error: err };
    }
  }
  const result = Extraction.safeParse(obj);
  if (!result.success) {
    return { ok: false, error: result.error };
  }
  return { ok: true, data: result.data };
}
