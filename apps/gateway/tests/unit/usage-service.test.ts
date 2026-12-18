import { describe, expect, it, vi } from 'vitest';
import type { UsageRepository } from '../../src/repositories/usage.repository.js';
import { UsageService } from '../../src/services/usage.service.js';
import type { CacheUsage, UsagePoint, UsageTotals } from '../../src/types/usage.js';
import { HttpError } from '../../src/utils/http-error.js';

const NOW = new Date('2026-03-10T12:30:00.000Z');
const DAY_MS = 86_400_000;

const emptyTotals: UsageTotals = {
  requests: 0,
  errors: 0,
  prompt_tokens: 0,
  completion_tokens: 0,
  cost_usd: 0,
  avg_latency_ms: null,
};

interface Data {
  totals?: UsageTotals;
  p95?: number | null;
  cache?: CacheUsage[];
  series?: UsagePoint[];
}

function service(data: Data = {}) {
  const timeseries = vi.fn((): Promise<UsagePoint[]> => Promise.resolve(data.series ?? []));
  const totals = vi.fn((): Promise<UsageTotals> => Promise.resolve(data.totals ?? emptyTotals));
  const repository = {
    totals,
    p95Latency: () => Promise.resolve(data.p95 ?? null),
    byModel: () => Promise.resolve([]),
    byProvider: () => Promise.resolve([]),
    byCacheStatus: () => Promise.resolve(data.cache ?? []),
    byKey: () => Promise.resolve([]),
    timeseries,
  } as unknown as UsageRepository;

  return { usage: new UsageService(repository), timeseries, totals };
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((error: unknown) => error);
}

describe('UsageService range', () => {
  it('defaults to the last seven days ending now', async () => {
    const summary = await service().usage.summarize({}, NOW);

    expect(summary.to).toBe(NOW.toISOString());
    expect(new Date(summary.from).getTime()).toBe(NOW.getTime() - 7 * DAY_MS);
  });

  it('rejects a range that ends before it starts', async () => {
    const error = await catchError(
      service().usage.summarize({ from: '2026-03-10T00:00:00Z', to: '2026-03-09T00:00:00Z' }, NOW),
    );

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(400);
  });

  it('rejects an empty range', async () => {
    const error = await catchError(
      service().usage.summarize({ from: '2026-03-10T00:00:00Z', to: '2026-03-10T00:00:00Z' }, NOW),
    );

    expect((error as HttpError).status).toBe(400);
  });

  it('accepts exactly 366 days and rejects more', async () => {
    const to = '2026-03-10T00:00:00.000Z';
    const ok = new Date(Date.parse(to) - 366 * DAY_MS).toISOString();
    const tooLong = new Date(Date.parse(to) - 366 * DAY_MS - 1).toISOString();

    await expect(service().usage.summarize({ from: ok, to }, NOW)).resolves.toBeDefined();

    const error = await catchError(service().usage.summarize({ from: tooLong, to }, NOW));

    expect((error as HttpError).status).toBe(400);
  });

  it('passes the key filter to the repository', async () => {
    const { usage, totals } = service();

    await usage.summarize({ api_key_id: 7 }, NOW);

    expect(totals).toHaveBeenCalledWith(expect.objectContaining({ apiKeyId: 7 }));
  });
});

describe('UsageService interval and buckets', () => {
  it('uses hours up to two days and fills every hour', async () => {
    const summary = await service().usage.summarize(
      { from: '2026-03-10T10:00:00Z', to: '2026-03-10T14:00:00Z' },
      NOW,
    );

    expect(summary.interval).toBe('hour');
    expect(summary.timeseries.map((point) => point.bucket)).toEqual([
      '2026-03-10T10:00:00.000Z',
      '2026-03-10T11:00:00.000Z',
      '2026-03-10T12:00:00.000Z',
      '2026-03-10T13:00:00.000Z',
    ]);
  });

  it('uses days beyond two days', async () => {
    const summary = await service().usage.summarize(
      { from: '2026-03-07T00:00:00Z', to: '2026-03-10T00:00:00Z' },
      NOW,
    );

    expect(summary.interval).toBe('day');
    expect(summary.timeseries).toHaveLength(3);
  });

  it('starts the first bucket at the start of the hour containing from', async () => {
    const summary = await service().usage.summarize(
      { from: '2026-03-10T10:45:00Z', to: '2026-03-10T12:15:00Z' },
      NOW,
    );

    expect(summary.timeseries[0]?.bucket).toBe('2026-03-10T10:00:00.000Z');
    expect(summary.timeseries).toHaveLength(3);
  });

  it('fills gaps with zeros and keeps found points', async () => {
    const found: UsagePoint = {
      bucket: '2026-03-08T00:00:00.000Z',
      requests: 5,
      errors: 1,
      cost_usd: 0.25,
      avg_latency_ms: 120.123456,
    };
    const summary = await service({ series: [found] }).usage.summarize(
      { from: '2026-03-07T00:00:00Z', to: '2026-03-10T00:00:00Z' },
      NOW,
    );

    expect(summary.timeseries[0]).toEqual({
      bucket: '2026-03-07T00:00:00.000Z',
      requests: 0,
      errors: 0,
      cost_usd: 0,
      avg_latency_ms: null,
    });
    expect(summary.timeseries[1]).toMatchObject({ requests: 5, errors: 1, avg_latency_ms: 120.1 });
  });
});

describe('UsageService totals', () => {
  it('computes the cache hit rate from hits and misses only', async () => {
    const cache: CacheUsage[] = [
      { cache_status: 'hit', requests: 6, avg_latency_ms: 2 },
      { cache_status: 'semantic_hit', requests: 2, avg_latency_ms: 3 },
      { cache_status: 'miss', requests: 12, avg_latency_ms: 800 },
      { cache_status: 'bypass', requests: 50, avg_latency_ms: 700 },
      { cache_status: 'none', requests: 9, avg_latency_ms: 5 },
    ];
    const summary = await service({ cache }).usage.summarize({}, NOW);

    expect(summary.totals.cache_hit_rate).toBe(0.4);
  });

  it('has no cache hit rate when nothing consulted the cache', async () => {
    const cache: CacheUsage[] = [{ cache_status: 'bypass', requests: 4, avg_latency_ms: 1 }];

    expect((await service({ cache }).usage.summarize({}, NOW)).totals.cache_hit_rate).toBeNull();
    expect((await service().usage.summarize({}, NOW)).totals.cache_hit_rate).toBeNull();
  });

  it('rounds latencies to one decimal and carries the p95', async () => {
    const summary = await service({
      totals: { ...emptyTotals, requests: 3, avg_latency_ms: 233.33333 },
      p95: 900,
      cache: [{ cache_status: 'miss', requests: 3, avg_latency_ms: 233.36 }],
    }).usage.summarize({}, NOW);

    expect(summary.totals.avg_latency_ms).toBe(233.3);
    expect(summary.totals.p95_latency_ms).toBe(900);
    expect(summary.by_cache_status[0]?.avg_latency_ms).toBe(233.4);
  });
});
