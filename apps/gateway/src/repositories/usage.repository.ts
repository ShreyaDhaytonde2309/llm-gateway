import type { Pool, RowDataPacket } from 'mysql2/promise';
import type { CacheStatus } from '../types/request-log.js';
import type {
  CacheUsage,
  KeyUsage,
  ModelUsage,
  ProviderUsage,
  UsageFilter,
  UsageInterval,
  UsagePoint,
  UsageTotals,
} from '../types/usage.js';

type Numeric = number | string;

interface TotalsRow extends RowDataPacket {
  requests: Numeric;
  errors: Numeric;
  prompt_tokens: Numeric;
  completion_tokens: Numeric;
  cost: Numeric;
  avg_latency_ms: Numeric | null;
}

interface ModelRow extends RowDataPacket {
  model: string;
  requests: Numeric;
  prompt_tokens: Numeric;
  completion_tokens: Numeric;
  cost: Numeric;
}

interface ProviderRow extends RowDataPacket {
  provider: string | null;
  requests: Numeric;
}

interface CacheRow extends RowDataPacket {
  cache_status: CacheStatus;
  requests: Numeric;
  avg_latency_ms: Numeric | null;
}

interface KeyRow extends RowDataPacket {
  api_key_id: Numeric;
  email: string;
  requests: Numeric;
  prompt_tokens: Numeric;
  completion_tokens: Numeric;
  cost: Numeric;
}

interface PointRow extends RowDataPacket {
  bucket: string;
  requests: Numeric;
  errors: Numeric;
  cost: Numeric;
  avg_latency_ms: Numeric | null;
}

interface LatencyRow extends RowDataPacket {
  latency_ms: Numeric;
}

const BUCKET_FORMATS: Record<UsageInterval, string> = {
  hour: '%Y-%m-%dT%H:00:00.000Z',
  day: '%Y-%m-%dT00:00:00.000Z',
};

const P95_FRACTION = 0.95;
const TOP_LIMIT = 20;

const SUMS = `
  COUNT(*) AS requests,
  COALESCE(SUM(l.prompt_tokens), 0) AS prompt_tokens,
  COALESCE(SUM(l.completion_tokens), 0) AS completion_tokens,
  COALESCE(SUM(l.cost_usd), 0) AS cost`;

function number(value: Numeric): number {
  return Number(value);
}

function nullableNumber(value: Numeric | null): number | null {
  return value === null ? null : Number(value);
}

function scope(filter: UsageFilter): { sql: string; params: (Date | number)[] } {
  const params: (Date | number)[] = [filter.from, filter.to];
  let sql = 'l.created_at >= ? AND l.created_at < ?';

  if (filter.apiKeyId !== undefined) {
    sql += ' AND l.api_key_id = ?';
    params.push(filter.apiKeyId);
  }

  return { sql, params };
}

export class UsageRepository {
  constructor(private readonly pool: Pool) {}

  async totals(filter: UsageFilter): Promise<UsageTotals> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<TotalsRow[]>(
      `SELECT ${SUMS},
        COALESCE(SUM(l.status_code >= 400), 0) AS errors,
        AVG(l.latency_ms) AS avg_latency_ms
      FROM request_logs l
      WHERE ${sql}`,
      params,
    );
    const row = rows[0];

    if (row === undefined) {
      return {
        requests: 0,
        errors: 0,
        prompt_tokens: 0,
        completion_tokens: 0,
        cost_usd: 0,
        avg_latency_ms: null,
      };
    }

    return {
      requests: number(row.requests),
      errors: number(row.errors),
      prompt_tokens: number(row.prompt_tokens),
      completion_tokens: number(row.completion_tokens),
      cost_usd: number(row.cost),
      avg_latency_ms: nullableNumber(row.avg_latency_ms),
    };
  }

  async p95Latency(filter: UsageFilter): Promise<number | null> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<LatencyRow[]>(
      `SELECT latency_ms FROM (
        SELECT l.latency_ms,
          ROW_NUMBER() OVER (ORDER BY l.latency_ms) AS position,
          COUNT(*) OVER () AS total
        FROM request_logs l
        WHERE ${sql}
      ) ranked
      WHERE position = CEIL(total * ${String(P95_FRACTION)})`,
      params,
    );
    const row = rows[0];

    return row === undefined ? null : number(row.latency_ms);
  }

  async byModel(filter: UsageFilter): Promise<ModelUsage[]> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<ModelRow[]>(
      `SELECT l.model, ${SUMS}
      FROM request_logs l
      WHERE ${sql}
      GROUP BY l.model
      ORDER BY cost DESC, requests DESC
      LIMIT ${String(TOP_LIMIT)}`,
      params,
    );

    return rows.map((row) => ({
      model: row.model,
      requests: number(row.requests),
      prompt_tokens: number(row.prompt_tokens),
      completion_tokens: number(row.completion_tokens),
      cost_usd: number(row.cost),
    }));
  }

  async byProvider(filter: UsageFilter): Promise<ProviderUsage[]> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<ProviderRow[]>(
      `SELECT l.provider, COUNT(*) AS requests
      FROM request_logs l
      WHERE ${sql}
      GROUP BY l.provider
      ORDER BY requests DESC`,
      params,
    );

    return rows.map((row) => ({ provider: row.provider, requests: number(row.requests) }));
  }

  async byCacheStatus(filter: UsageFilter): Promise<CacheUsage[]> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<CacheRow[]>(
      `SELECT l.cache_status, COUNT(*) AS requests, AVG(l.latency_ms) AS avg_latency_ms
      FROM request_logs l
      WHERE ${sql}
      GROUP BY l.cache_status
      ORDER BY requests DESC`,
      params,
    );

    return rows.map((row) => ({
      cache_status: row.cache_status,
      requests: number(row.requests),
      avg_latency_ms: nullableNumber(row.avg_latency_ms),
    }));
  }

  async byKey(filter: UsageFilter): Promise<KeyUsage[]> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<KeyRow[]>(
      `SELECT l.api_key_id, u.email, ${SUMS}
      FROM request_logs l
      JOIN api_keys k ON k.id = l.api_key_id
      JOIN users u ON u.id = k.user_id
      WHERE ${sql}
      GROUP BY l.api_key_id, u.email
      ORDER BY cost DESC, requests DESC
      LIMIT ${String(TOP_LIMIT)}`,
      params,
    );

    return rows.map((row) => ({
      api_key_id: number(row.api_key_id),
      email: row.email,
      requests: number(row.requests),
      prompt_tokens: number(row.prompt_tokens),
      completion_tokens: number(row.completion_tokens),
      cost_usd: number(row.cost),
    }));
  }

  async timeseries(filter: UsageFilter, interval: UsageInterval): Promise<UsagePoint[]> {
    const { sql, params } = scope(filter);
    const [rows] = await this.pool.execute<PointRow[]>(
      `SELECT DATE_FORMAT(l.created_at, '${BUCKET_FORMATS[interval]}') AS bucket,
        COUNT(*) AS requests,
        COALESCE(SUM(l.status_code >= 400), 0) AS errors,
        COALESCE(SUM(l.cost_usd), 0) AS cost,
        AVG(l.latency_ms) AS avg_latency_ms
      FROM request_logs l
      WHERE ${sql}
      GROUP BY bucket
      ORDER BY bucket`,
      params,
    );

    return rows.map((row) => ({
      bucket: row.bucket,
      requests: number(row.requests),
      errors: number(row.errors),
      cost_usd: number(row.cost),
      avg_latency_ms: nullableNumber(row.avg_latency_ms),
    }));
  }
}
