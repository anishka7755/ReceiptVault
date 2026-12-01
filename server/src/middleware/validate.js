import { z } from 'zod';
import { AppError } from './errors.js';

const uuidSchema = z.string().uuid();

export function parseBody(schema, body) {
  const result = schema.safeParse(body ?? {});
  if (result.success) {
    return result.data;
  }

  const fields = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }

  const firstMessage = result.error.issues[0]?.message || 'Please check your input.';
  throw new AppError(400, 'VALIDATION', firstMessage, fields);
}

export function assertUuid(value, label = 'Resource') {
  if (!uuidSchema.safeParse(value).success) {
    throw new AppError(404, 'NOT_FOUND', `${label} not found.`);
  }
  return value;
}
