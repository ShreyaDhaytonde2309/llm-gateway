import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ExactCache } from '../../src/cache/exact-cache.js';
import type { RedisClient } from '../../src/redis/create-client.js';
import type { ChatRequest } from '../../src/types/chat.js';

const request: ChatRequest = {
  model: 'gpt-4o-mini',
  messages: [{ role: 'user', content: 'hello' }],
  temperature: 0.2,
};

function fakeRedis(
  overrides: { get?: () => Promise<string | null>; set?: () => Promise<unknown> } = {},
) {
  const get = vi.fn<(key: string) => Promise<string | null>>(() =>
    overrides.get === undefined ? Promise.resolve(null) : overrides.get(),
  );
  const set = vi.fn<(key: string, value: string, options: unknown) => Promise<unknown>>(() =>
    overrides.set === undefined ? Promise.resolve('OK') : overrides.set(),
  );
  const redis = { get, set } as unknown as RedisClient;

  return { redis, get, set };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ExactCache', () => {
  it('uses the same key for the same request with reordered fields', async () => {
    const { redis, get } = fakeRedis();
    const cache = new ExactCache(redis, 60);

    await cache.get(1, { temperature: 0.2, messages: request.messages, model: request.model });
    await cache.get(1, request);

    expect(get.mock.calls[0]?.[0]).toBe(get.mock.calls[1]?.[0]);
  });

  it('scopes the key to the user', async () => {
    const { redis, get } = fakeRedis();
    const cache = new ExactCache(redis, 60);

    await cache.get(1, request);
    await cache.get(2, request);

    expect(get.mock.calls[0]?.[0]).toMatch(/^cache:v1:1:[0-9a-f]{64}$/);
    expect(get.mock.calls[1]?.[0]).toMatch(/^cache:v1:2:[0-9a-f]{64}$/);
    expect(get.mock.calls[0]?.[0]).not.toBe(get.mock.calls[1]?.[0]);
  });

  it('uses another key when the request changes', async () => {
    const { redis, get } = fakeRedis();
    const cache = new ExactCache(redis, 60);

    await cache.get(1, request);
    await cache.get(1, { ...request, temperature: 0.9 });

    expect(get.mock.calls[0]?.[0]).not.toBe(get.mock.calls[1]?.[0]);
  });

  it('returns a stored body and nothing on a miss', async () => {
    const hit = new ExactCache(fakeRedis({ get: () => Promise.resolve('{"id":"c1"}') }).redis, 60);
    const miss = new ExactCache(fakeRedis().redis, 60);

    expect(await hit.get(1, request)).toBe('{"id":"c1"}');
    expect(await miss.get(1, request)).toBeUndefined();
  });

  it('stores the body with the configured expiry', async () => {
    const { redis, set } = fakeRedis();

    await new ExactCache(redis, 120).set(1, request, '{"id":"c1"}');

    expect(set).toHaveBeenCalledWith(expect.stringMatching(/^cache:v1:1:/), '{"id":"c1"}', {
      expiration: { type: 'EX', value: 120 },
    });
  });

  it('does not store a body over one megabyte', async () => {
    const { redis, set } = fakeRedis();

    await new ExactCache(redis, 60).set(1, request, 'x'.repeat(1_048_577));

    expect(set).not.toHaveBeenCalled();
  });

  it('treats a read failure as a miss', async () => {
    const cache = new ExactCache(
      fakeRedis({ get: () => Promise.reject(new Error('down')) }).redis,
      60,
    );

    expect(await cache.get(1, request)).toBeUndefined();
  });

  it('ignores a write failure', async () => {
    const cache = new ExactCache(
      fakeRedis({ set: () => Promise.reject(new Error('down')) }).redis,
      60,
    );

    await expect(cache.set(1, request, 'body')).resolves.toBeUndefined();
  });
});
