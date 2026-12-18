import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { chatBody, startHarness, type Harness, type TestKey } from './harness.js';
import { failWith } from './mock-provider.js';

const totalsSchema = z.object({
  totals: z.looseObject({
    requests: z.number(),
    errors: z.number(),
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    cost_usd: z.number(),
    cache_hit_rate: z.number().nullable(),
  }),
  by_provider: z.array(z.object({ provider: z.string().nullable(), requests: z.number() })),
});

let harness: Harness;
let key: TestKey;

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  harness = await startHarness();
});

afterAll(async () => {
  await harness.close();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await harness.reset();
  key = await harness.createKey();
});

describe('request logging', () => {
  it('logs a completed request with its tokens, provider and cache status', async () => {
    await harness.chat(key.key);

    const [entry, ...rest] = await harness.collectLogs(1);

    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({
      apiKeyId: key.id,
      model: 'gpt-4o-mini',
      provider: 'openai',
      promptTokens: 100,
      completionTokens: 50,
      cacheStatus: 'miss',
      statusCode: 200,
    });
    expect(entry?.latencyMs).toBeGreaterThanOrEqual(0);
    expect(new Date(entry?.createdAt ?? '').getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it('logs the tokens of a streamed request', async () => {
    await (await harness.chat(key.key, chatBody('Streamed', { stream: true }))).text();

    const [entry] = await harness.collectLogs(1);

    expect(entry).toMatchObject({
      provider: 'openai',
      promptTokens: 100,
      completionTokens: 50,
      cacheStatus: 'miss',
      statusCode: 200,
    });
  });

  it('logs a cache hit with zero tokens and no provider', async () => {
    await harness.chat(key.key);
    await vi.waitFor(async () => {
      expect(await harness.cachedKeys()).toHaveLength(1);
    });
    await harness.chat(key.key);

    const entries = await harness.collectLogs(2);

    expect(entries[1]).toMatchObject({
      provider: null,
      promptTokens: 0,
      completionTokens: 0,
      cacheStatus: 'hit',
      statusCode: 200,
    });
  });

  it('logs a bypassed request', async () => {
    await harness.chat(key.key, chatBody(), { 'Cache-Control': 'no-cache' });

    const [entry] = await harness.collectLogs(1);

    expect(entry?.cacheStatus).toBe('bypass');
  });

  it('logs a failed request with its status and no tokens', async () => {
    harness.primary.respondWith(failWith(400));
    await harness.chat(key.key);

    const [entry] = await harness.collectLogs(1);

    expect(entry).toMatchObject({
      statusCode: 502,
      provider: null,
      promptTokens: null,
      completionTokens: null,
      cacheStatus: 'none',
    });
  });

  it('logs an invalid request with the model unknown', async () => {
    await harness.chat(key.key, { messages: [] });

    const [entry] = await harness.collectLogs(1);

    expect(entry).toMatchObject({ statusCode: 400, model: 'unknown' });
  });

  it('logs a request that was refused by the rate limit', async () => {
    const limited = await harness.createKey({ rateLimitPerMinute: 1 });

    await harness.chat(limited.key);
    await harness.chat(limited.key, chatBody('Refused'));

    const entries = await harness.collectLogs(2);

    expect(entries.map((entry) => entry.statusCode)).toEqual([200, 429]);
  });

  it('does not log a request that failed authentication', async () => {
    await harness.chat('lgw_unknown');
    await harness.chat(key.key);

    const entries = await harness.collectLogs(1);

    expect(entries).toHaveLength(1);
    expect(entries[0]?.apiKeyId).toBe(key.id);
  });

  it('truncates an oversized model name instead of dropping the log', async () => {
    await harness.chat(key.key, chatBody('Long', { model: 'm'.repeat(300) }));

    const [entry] = await harness.collectLogs(1);

    expect(entry?.model).toHaveLength(128);
  });
});

describe('logs to usage', () => {
  it('prices stored logs from the model price table', async () => {
    await harness.chat(key.key);
    await harness.persistLogs(await harness.collectLogs(1));

    const rows = await harness.query<{ cost_usd: string }>(
      'SELECT cost_usd FROM request_logs WHERE api_key_id = ?',
      [key.id],
    );

    expect(Number(rows[0]?.cost_usd)).toBeCloseTo((100 * 0.15 + 50 * 0.6) / 1_000_000, 10);
  });

  it('leaves the cost empty for a model without a price', async () => {
    await harness.chat(key.key, chatBody('Unpriced', { model: 'unpriced-model' }));
    await harness.persistLogs(await harness.collectLogs(1));

    const rows = await harness.query<{ cost_usd: string | null }>(
      'SELECT cost_usd FROM request_logs WHERE api_key_id = ?',
      [key.id],
    );

    expect(rows[0]?.cost_usd).toBeNull();
  });

  it('shows up in the usage api', async () => {
    await harness.chat(key.key, chatBody('Miss'));
    await vi.waitFor(async () => {
      expect(await harness.cachedKeys()).toHaveLength(1);
    });
    await harness.chat(key.key, chatBody('Miss'));
    await harness.chat(key.key, chatBody('Bypass'), { 'Cache-Control': 'no-cache' });
    await harness.persistLogs(await harness.collectLogs(3));

    const response = await harness.admin(`/v1/usage?api_key_id=${String(key.id)}`);
    const body = totalsSchema.parse(await response.json());

    expect(body.totals.requests).toBe(3);
    expect(body.totals.errors).toBe(0);
    expect(body.totals.prompt_tokens).toBe(200);
    expect(body.totals.completion_tokens).toBe(100);
    expect(body.totals.cost_usd).toBeCloseTo(2 * 0.000045, 10);
    expect(body.totals.cache_hit_rate).toBe(0.5);
    expect(body.by_provider).toEqual(
      expect.arrayContaining([
        { provider: 'openai', requests: 2 },
        { provider: null, requests: 1 },
      ]),
    );
  });
});
