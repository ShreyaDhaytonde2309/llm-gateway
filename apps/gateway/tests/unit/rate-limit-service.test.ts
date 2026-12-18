import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TokenBucketLimiter } from '../../src/redis/token-bucket-limiter.js';
import { RateLimitService } from '../../src/services/rate-limit.service.js';

function limiter(
  result: () => Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }>,
) {
  const consume = vi.fn(result);

  return { bucket: { consume } as unknown as TokenBucketLimiter, consume };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('RateLimitService', () => {
  it('returns the decision with the limit', async () => {
    const { bucket, consume } = limiter(() =>
      Promise.resolve({ allowed: true, remaining: 41, retryAfterSeconds: 0 }),
    );
    const decision = await new RateLimitService(bucket).check(9, 60);

    expect(decision).toEqual({ allowed: true, limit: 60, remaining: 41, retryAfterSeconds: 0 });
    expect(consume).toHaveBeenCalledWith(9, 60);
  });

  it('passes a refusal through', async () => {
    const { bucket } = limiter(() =>
      Promise.resolve({ allowed: false, remaining: 0, retryAfterSeconds: 4 }),
    );
    const decision = await new RateLimitService(bucket).check(9, 60);

    expect(decision?.allowed).toBe(false);
    expect(decision?.retryAfterSeconds).toBe(4);
  });

  it('fails open when the limiter is unavailable', async () => {
    const { bucket } = limiter(() => Promise.reject(new Error('redis down')));

    expect(await new RateLimitService(bucket).check(9, 60)).toBeUndefined();
  });
});
