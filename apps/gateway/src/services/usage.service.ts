import type { UsageRepository } from '../repositories/usage.repository.js';
import { HttpError } from '../utils/http-error.js';
import type {
  UsageFilter,
  UsageInterval,
  UsagePoint,
  UsageQuery,
  UsageSummary,
} from '../types/usage.js';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const DEFAULT_RANGE_MS = 7 * DAY_MS;
const MAX_RANGE_MS = 366 * DAY_MS;
const HOURLY_MAX_RANGE_MS = 2 * DAY_MS;
const LATENCY_DECIMALS = 10;

function roundLatency(value: number | null): number | null {
  return value === null ? null : Math.round(value * LATENCY_DECIMALS) / LATENCY_DECIMALS;
}

function fillBuckets(
  filter: UsageFilter,
  interval: UsageInterval,
  found: UsagePoint[],
): UsagePoint[] {
  const step = interval === 'hour' ? HOUR_MS : DAY_MS;
  const byBucket = new Map(found.map((point) => [point.bucket, point]));
  const points: UsagePoint[] = [];

  for (
    let t = Math.floor(filter.from.getTime() / step) * step;
    t < filter.to.getTime();
    t += step
  ) {
    const bucket = new Date(t).toISOString();

    points.push(
      byBucket.get(bucket) ?? { bucket, requests: 0, errors: 0, cost_usd: 0, avg_latency_ms: null },
    );
  }

  return points.map((point) => ({ ...point, avg_latency_ms: roundLatency(point.avg_latency_ms) }));
}

export class UsageService {
  constructor(private readonly repository: UsageRepository) {}

  async summarize(query: UsageQuery, now: Date = new Date()): Promise<UsageSummary> {
    const to = query.to === undefined ? now : new Date(query.to);
    const from =
      query.from === undefined ? new Date(to.getTime() - DEFAULT_RANGE_MS) : new Date(query.from);
    const range = to.getTime() - from.getTime();

    if (range <= 0) {
      throw new HttpError(400, 'from must be before to');
    }

    if (range > MAX_RANGE_MS) {
      throw new HttpError(400, 'The range must not be longer than 366 days');
    }

    const interval: UsageInterval = range <= HOURLY_MAX_RANGE_MS ? 'hour' : 'day';
    const filter: UsageFilter = { from, to, apiKeyId: query.api_key_id };
    const [totals, p95, byModel, byProvider, byCacheStatus, byKey, series] = await Promise.all([
      this.repository.totals(filter),
      this.repository.p95Latency(filter),
      this.repository.byModel(filter),
      this.repository.byProvider(filter),
      this.repository.byCacheStatus(filter),
      this.repository.byKey(filter),
      this.repository.timeseries(filter, interval),
    ]);

    const hits = byCacheStatus
      .filter((entry) => entry.cache_status === 'hit' || entry.cache_status === 'semantic_hit')
      .reduce((sum, entry) => sum + entry.requests, 0);
    const misses = byCacheStatus
      .filter((entry) => entry.cache_status === 'miss')
      .reduce((sum, entry) => sum + entry.requests, 0);

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      interval,
      totals: {
        ...totals,
        avg_latency_ms: roundLatency(totals.avg_latency_ms),
        p95_latency_ms: p95,
        cache_hit_rate: hits + misses === 0 ? null : hits / (hits + misses),
      },
      by_model: byModel,
      by_provider: byProvider,
      by_cache_status: byCacheStatus.map((entry) => ({
        ...entry,
        avg_latency_ms: roundLatency(entry.avg_latency_ms),
      })),
      by_key: byKey,
      timeseries: fillBuckets(filter, interval, series),
    };
  }
}
