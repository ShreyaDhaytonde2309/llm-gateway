import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chatBody, startHarness, type Harness } from './harness.js';

let harness: Harness;

beforeAll(async () => {
  harness = await startHarness();
});

afterAll(async () => {
  await harness.close();
});

beforeEach(async () => {
  await harness.reset();
});

describe('rate limiting', () => {
  it('reports the limit and what is left on every answer', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 5 });
    const remaining: (string | null)[] = [];

    for (let index = 0; index < 3; index += 1) {
      const response = await harness.chat(key.key, chatBody(`Question ${String(index)}`));

      expect(response.headers.get('x-ratelimit-limit')).toBe('5');
      remaining.push(response.headers.get('x-ratelimit-remaining'));
    }

    expect(remaining).toEqual(['4', '3', '2']);
  });

  it('answers 429 with Retry-After once the allowance is used', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 3 });

    for (let index = 0; index < 3; index += 1) {
      expect((await harness.chat(key.key, chatBody(`Question ${String(index)}`))).status).toBe(200);
    }

    const refused = await harness.chat(key.key, chatBody('One too many'));

    expect(refused.status).toBe(429);
    expect(refused.headers.get('x-ratelimit-remaining')).toBe('0');
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(harness.primary.requests).toHaveLength(3);
  });

  it('counts cache hits against the allowance', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 2 });

    await harness.chat(key.key);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect((await harness.chat(key.key)).headers.get('x-cache')).toBe('HIT');
    expect((await harness.chat(key.key)).status).toBe(429);
  });

  it('keeps a separate allowance for each key', async () => {
    const busy = await harness.createKey({ rateLimitPerMinute: 1 });
    const quiet = await harness.createKey({ rateLimitPerMinute: 1 });

    expect((await harness.chat(busy.key)).status).toBe(200);
    expect((await harness.chat(busy.key)).status).toBe(429);
    expect((await harness.chat(quiet.key)).status).toBe(200);
  });

  it('does not count requests that fail authentication', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 1 });

    for (let index = 0; index < 5; index += 1) {
      expect((await harness.chat('lgw_unknown')).status).toBe(401);
    }

    expect((await harness.chat(key.key)).status).toBe(200);
  });

  it('refills the bucket over time', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 120 });
    let refused = 0;

    for (let index = 0; index < 125; index += 1) {
      const response = await harness.chat(key.key, chatBody('Same prompt'));

      if (response.status === 429) {
        refused += 1;
      }
    }

    expect(refused).toBeGreaterThan(0);

    await new Promise((resolve) => setTimeout(resolve, 1200));

    expect((await harness.chat(key.key, chatBody('Same prompt'))).status).toBe(200);
  });

  it('lets a burst use the whole allowance at once', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 10 });
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        harness.chat(key.key, chatBody(`Burst ${String(index)}`)),
      ),
    );

    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect((await harness.chat(key.key, chatBody('After the burst'))).status).toBe(429);
  });

  it('never lets concurrent requests exceed the allowance', async () => {
    const key = await harness.createKey({ rateLimitPerMinute: 5 });
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        harness.chat(key.key, chatBody(`Concurrent ${String(index)}`)),
      ),
    );
    const allowed = responses.filter((response) => response.status === 200).length;

    expect(allowed).toBe(5);
    expect(responses.filter((response) => response.status === 429)).toHaveLength(15);
  });
});
