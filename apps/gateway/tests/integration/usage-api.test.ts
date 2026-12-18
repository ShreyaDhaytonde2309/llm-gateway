import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { startHarness, type Harness, type TestKey } from './harness.js';

const summarySchema = z.object({
  from: z.string(),
  to: z.string(),
  interval: z.enum(['hour', 'day']),
  totals: z.object({
    requests: z.number(),
    errors: z.number(),
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    cost_usd: z.number(),
    avg_latency_ms: z.number().nullable(),
    p95_latency_ms: z.number().nullable(),
    cache_hit_rate: z.number().nullable(),
  }),
  by_model: z.array(
    z.object({
      model: z.string(),
      requests: z.number(),
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost_usd: z.number(),
    }),
  ),
  by_provider: z.array(z.object({ provider: z.string().nullable(), requests: z.number() })),
  by_cache_status: z.array(
    z.object({
      cache_status: z.string(),
      requests: z.number(),
      avg_latency_ms: z.number().nullable(),
    }),
  ),
  by_key: z.array(z.object({ api_key_id: z.number(), email: z.string(), requests: z.number() })),
  timeseries: z.array(
    z.object({
      bucket: z.string(),
      requests: z.number(),
      errors: z.number(),
      cost_usd: z.number(),
      avg_latency_ms: z.number().nullable(),
    }),
  ),
});

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

const FROM = '2026-01-10T00:00:00.000Z';
const TO = '2026-01-13T00:00:00.000Z';

let harness: Harness;
let key: TestKey;
let other: TestKey;

interface Row {
  at: string;
  model: string;
  provider: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  cost: number | null;
  latency: number;
  cache: string;
  status: number;
}

const rows: Row[] = [
  {
    at: '2026-01-10 00:00:00.000',
    model: 'gpt-4o-mini',
    provider: 'openai',
    promptTokens: 0,
    completionTokens: 0,
    cost: 0,
    latency: 7,
    cache: 'semantic_hit',
    status: 200,
  },
  {
    at: '2026-01-10 08:00:00.000',
    model: 'gpt-4o-mini',
    provider: 'openai',
    promptTokens: 1000,
    completionTokens: 500,
    cost: 0.1,
    latency: 100,
    cache: 'miss',
    status: 200,
  },
  {
    at: '2026-01-10 09:00:00.000',
    model: 'gpt-4o-mini',
    provider: 'openai',
    promptTokens: 2000,
    completionTokens: 1000,
    cost: 0.2,
    latency: 300,
    cache: 'miss',
    status: 200,
  },
  {
    at: '2026-01-10 10:00:00.000',
    model: 'gpt-4o-mini',
    provider: null,
    promptTokens: 0,
    completionTokens: 0,
    cost: 0,
    latency: 5,
    cache: 'hit',
    status: 200,
  },
  {
    at: '2026-01-11 12:00:00.000',
    model: 'gpt-4o',
    provider: 'backup',
    promptTokens: 100,
    completionTokens: 100,
    cost: 0.5,
    latency: 900,
    cache: 'miss',
    status: 200,
  },
  {
    at: '2026-01-11 13:00:00.000',
    model: 'gpt-4o',
    provider: null,
    promptTokens: null,
    completionTokens: null,
    cost: null,
    latency: 50,
    cache: 'none',
    status: 502,
  },
  {
    at: '2026-01-09 23:59:59.999',
    model: 'gpt-4o',
    provider: 'openai',
    promptTokens: 9999,
    completionTokens: 9999,
    cost: 9,
    latency: 9999,
    cache: 'miss',
    status: 200,
  },
  {
    at: '2026-01-13 00:00:00.000',
    model: 'gpt-4o',
    provider: 'openai',
    promptTokens: 9999,
    completionTokens: 9999,
    cost: 9,
    latency: 9999,
    cache: 'miss',
    status: 200,
  },
];

async function seed(apiKeyId: number, data: Row[]): Promise<void> {
  for (const row of data) {
    await harness.query(
      `INSERT INTO request_logs
        (api_key_id, model, provider, prompt_tokens, completion_tokens, cost_usd, latency_ms, cache_status, status_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        apiKeyId,
        row.model,
        row.provider,
        row.promptTokens,
        row.completionTokens,
        row.cost,
        row.latency,
        row.cache,
        row.status,
        row.at,
      ],
    );
  }
}

async function usage(params: Record<string, string>, token = harness.adminToken) {
  const query = new URLSearchParams(params).toString();

  return fetch(`${harness.baseUrl}/v1/usage?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function summary(params: Record<string, string>) {
  const response = await usage({ from: FROM, to: TO, api_key_id: String(key.id), ...params });

  expect(response.status).toBe(200);

  return summarySchema.parse(await response.json());
}

beforeAll(async () => {
  harness = await startHarness();
  key = await harness.createKey();
  other = await harness.createKey();
  await seed(key.id, rows);
  await seed(other.id, [
    {
      at: '2026-01-10 11:00:00.000',
      model: 'gpt-4o-mini',
      provider: 'openai',
      promptTokens: 10,
      completionTokens: 10,
      cost: 1,
      latency: 10,
      cache: 'miss',
      status: 200,
    },
  ]);
});

afterAll(async () => {
  await harness.close();
});

describe('usage api access', () => {
  it('requires the admin token', async () => {
    const response = await fetch(`${harness.baseUrl}/v1/usage`);

    expect(response.status).toBe(401);
    expect(errorSchema.parse(await response.json()).error.message).toBe('Invalid admin token');
  });

  it('rejects a wrong admin token', async () => {
    expect((await usage({}, 'wrong')).status).toBe(401);
  });

  it('is never cached by clients', async () => {
    expect((await usage({ from: FROM, to: TO })).headers.get('cache-control')).toBe('no-store');
  });
});

describe('usage api validation', () => {
  it.each([
    ['a from that is not a date', { from: 'yesterday' }],
    ['a to that is not a date', { to: 'tomorrow' }],
    ['a key id of zero', { api_key_id: '0' }],
    ['a negative key id', { api_key_id: '-3' }],
    ['a key id that is not a number', { api_key_id: 'abc' }],
    ['a fractional key id', { api_key_id: '1.5' }],
    ['a range that ends before it starts', { from: TO, to: FROM }],
    ['an empty range', { from: FROM, to: FROM }],
    ['a range over 366 days', { from: '2024-12-01T00:00:00Z', to: '2026-01-13T00:00:00Z' }],
  ])('rejects %s with 400', async (_name, params) => {
    const response = await usage(params);

    expect(response.status).toBe(400);
    expect(errorSchema.safeParse(await response.json()).success).toBe(true);
  });

  it('accepts dates with an offset', async () => {
    const response = await usage({
      from: '2026-01-10T01:00:00+01:00',
      to: '2026-01-13T00:00:00+00:00',
      api_key_id: String(key.id),
    });

    expect(response.status).toBe(200);
  });

  it('uses the last seven days when no range is given', async () => {
    const body = summarySchema.parse(await (await usage({ api_key_id: String(key.id) })).json());

    expect(body.interval).toBe('day');
    expect(body.timeseries.length).toBeGreaterThanOrEqual(7);
    expect(body.totals.requests).toBe(0);
  });
});

describe('usage api totals', () => {
  it('sums the rows inside the range and nothing outside it', async () => {
    const { totals } = await summary({});

    expect(totals.requests).toBe(6);
    expect(totals.errors).toBe(1);
    expect(totals.prompt_tokens).toBe(3100);
    expect(totals.completion_tokens).toBe(1600);
    expect(totals.cost_usd).toBeCloseTo(0.8, 8);
  });

  it('reports the average and the p95 latency', async () => {
    const { totals } = await summary({});

    expect(totals.avg_latency_ms).toBe(227);
    expect(totals.p95_latency_ms).toBe(900);
  });

  it('counts hits and semantic hits against misses for the hit rate', async () => {
    expect((await summary({})).totals.cache_hit_rate).toBeCloseTo(0.4, 10);
  });

  it('returns zeros and nulls for an empty range', async () => {
    const empty = await summary({ from: '2026-02-01T00:00:00Z', to: '2026-02-02T00:00:00Z' });

    expect(empty.totals).toEqual({
      requests: 0,
      errors: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      cost_usd: 0,
      avg_latency_ms: null,
      p95_latency_ms: null,
      cache_hit_rate: null,
    });
    expect(empty.by_model).toEqual([]);
    expect(empty.by_key).toEqual([]);
  });

  it('filters to one key', async () => {
    const { totals, by_key: byKey } = await summary({ api_key_id: String(other.id) });

    expect(totals.requests).toBe(1);
    expect(byKey).toHaveLength(1);
    expect(byKey[0]?.api_key_id).toBe(other.id);
  });

  it('lists every key when no key is chosen', async () => {
    const response = await usage({ from: FROM, to: TO });
    const body = summarySchema.parse(await response.json());
    const ids = body.by_key.map((entry) => entry.api_key_id);

    expect(ids).toEqual(expect.arrayContaining([key.id, other.id]));
  });
});

describe('usage api breakdowns', () => {
  it('ranks models by cost', async () => {
    const { by_model: byModel } = await summary({});

    expect(byModel.map((entry) => entry.model)).toEqual(['gpt-4o', 'gpt-4o-mini']);
    expect(byModel[0]).toMatchObject({ requests: 2, prompt_tokens: 100, completion_tokens: 100 });
    expect(byModel[0]?.cost_usd).toBeCloseTo(0.5, 8);
    expect(byModel[1]).toMatchObject({ requests: 4, prompt_tokens: 3000, completion_tokens: 1500 });
    expect(byModel[1]?.cost_usd).toBeCloseTo(0.3, 8);
  });

  it('counts requests by provider, with null for requests no provider answered', async () => {
    const { by_provider: byProvider } = await summary({});

    expect(byProvider).toEqual([
      { provider: 'openai', requests: 3 },
      { provider: null, requests: 2 },
      { provider: 'backup', requests: 1 },
    ]);
  });

  it('counts requests by cache status with their average latency', async () => {
    const { by_cache_status: byStatus } = await summary({});
    const find = (status: string) => byStatus.find((entry) => entry.cache_status === status);

    expect(find('miss')).toMatchObject({ requests: 3, avg_latency_ms: 433.3 });
    expect(find('hit')).toMatchObject({ requests: 1, avg_latency_ms: 5 });
    expect(find('semantic_hit')).toMatchObject({ requests: 1, avg_latency_ms: 7 });
    expect(find('none')).toMatchObject({ requests: 1, avg_latency_ms: 50 });
  });

  it('names the key owner', async () => {
    const { by_key: byKey } = await summary({});

    expect(byKey[0]).toMatchObject({ api_key_id: key.id, email: key.email, requests: 6 });
  });
});

describe('usage api time series', () => {
  it('buckets a multi day range by day and fills the empty day', async () => {
    const { interval, timeseries } = await summary({});

    expect(interval).toBe('day');
    expect(timeseries.map((point) => point.bucket)).toEqual([
      '2026-01-10T00:00:00.000Z',
      '2026-01-11T00:00:00.000Z',
      '2026-01-12T00:00:00.000Z',
    ]);
    expect(timeseries[0]).toMatchObject({ requests: 4, errors: 0, avg_latency_ms: 103 });
    expect(timeseries[0]?.cost_usd).toBeCloseTo(0.3, 8);
    expect(timeseries[1]).toMatchObject({ requests: 2, errors: 1, avg_latency_ms: 475 });
    expect(timeseries[1]?.cost_usd).toBeCloseTo(0.5, 8);
    expect(timeseries[2]).toEqual({
      bucket: '2026-01-12T00:00:00.000Z',
      requests: 0,
      errors: 0,
      cost_usd: 0,
      avg_latency_ms: null,
    });
  });

  it('buckets a short range by hour', async () => {
    const { interval, timeseries } = await summary({
      from: '2026-01-10T07:00:00Z',
      to: '2026-01-10T11:00:00Z',
    });

    expect(interval).toBe('hour');
    expect(timeseries.map((point) => [point.bucket, point.requests])).toEqual([
      ['2026-01-10T07:00:00.000Z', 0],
      ['2026-01-10T08:00:00.000Z', 1],
      ['2026-01-10T09:00:00.000Z', 1],
      ['2026-01-10T10:00:00.000Z', 1],
    ]);
  });

  it('includes a row at the start of the range and leaves out one at the end', async () => {
    const { totals } = await summary({
      from: '2026-01-10T00:00:00Z',
      to: '2026-01-10T00:00:00.001Z',
    });

    expect(totals.requests).toBe(1);
  });
});
