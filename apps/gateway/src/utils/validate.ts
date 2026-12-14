import type { ZodType } from 'zod';
import { HttpError } from './http-error.js';

export function parseOrThrow<T>(schema: ZodType<T>, input: unknown, label = 'body'): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.map(String).join('.') || label}: ${issue.message}`)
      .join('; ');

    throw new HttpError(400, message);
  }

  return result.data;
}
