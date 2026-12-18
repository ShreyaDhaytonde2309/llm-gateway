import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../../src/utils/http-error.js';
import { parseOrThrow } from '../../src/utils/validate.js';

const schema = z.object({ name: z.string(), nested: z.object({ count: z.number() }) });

function catchError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }

  return undefined;
}

describe('parseOrThrow', () => {
  it('returns the parsed value', () => {
    expect(parseOrThrow(schema, { name: 'a', nested: { count: 1 } })).toEqual({
      name: 'a',
      nested: { count: 1 },
    });
  });

  it('throws a 400 HttpError that names the failing path', () => {
    const error = catchError(() => parseOrThrow(schema, { name: 'a', nested: { count: 'x' } }));

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(400);
    expect((error as HttpError).message).toContain('nested.count');
  });

  it('uses the label when the failure has no path', () => {
    const error = catchError(() => parseOrThrow(z.string(), 5, 'id'));

    expect((error as HttpError).message).toContain('id:');
  });

  it('lists every issue', () => {
    const error = catchError(() => parseOrThrow(schema, {}));

    expect((error as HttpError).message).toContain('name');
    expect((error as HttpError).message).toContain('nested');
  });
});
