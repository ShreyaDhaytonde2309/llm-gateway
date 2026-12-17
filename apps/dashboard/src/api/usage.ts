import { z } from 'zod';

const count = z.number();
const nullableCount = z.number().nullable();

const usageSchema = z.object({
  from: z.string(),
  to: z.string(),
  interval: z.enum(['hour', 'day']),
  totals: z.object({
    requests: count,
    errors: count,
    prompt_tokens: count,
    completion_tokens: count,
    cost_usd: count,
    avg_latency_ms: nullableCount,
    p95_latency_ms: nullableCount,
    cache_hit_rate: nullableCount,
  }),
  by_model: z.array(
    z.object({
      model: z.string(),
      requests: count,
      prompt_tokens: count,
      completion_tokens: count,
      cost_usd: count,
    }),
  ),
  by_provider: z.array(z.object({ provider: z.string().nullable(), requests: count })),
  by_cache_status: z.array(
    z.object({
      cache_status: z.enum(['none', 'hit', 'semantic_hit', 'miss', 'bypass']),
      requests: count,
      avg_latency_ms: nullableCount,
    }),
  ),
  by_key: z.array(
    z.object({
      api_key_id: count,
      email: z.string(),
      requests: count,
      prompt_tokens: count,
      completion_tokens: count,
      cost_usd: count,
    }),
  ),
  timeseries: z.array(
    z.object({
      bucket: z.string(),
      requests: count,
      errors: count,
      cost_usd: count,
      avg_latency_ms: nullableCount,
    }),
  ),
});

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

export type UsageSummary = z.infer<typeof usageSchema>;
export type CacheStatus = UsageSummary['by_cache_status'][number]['cache_status'];

export interface UsageQuery {
  from: string;
  apiKeyId: number | undefined;
}

export class UnauthorizedError extends Error {
  constructor() {
    super('The admin token was rejected');
    this.name = 'UnauthorizedError';
  }
}

async function readErrorMessage(response: Response): Promise<string> {
  const parsed = errorSchema.safeParse(await response.json().catch(() => undefined));

  return parsed.success
    ? parsed.data.error.message
    : `The gateway returned status ${String(response.status)}`;
}

export async function fetchUsage(
  token: string,
  query: UsageQuery,
  signal: AbortSignal,
): Promise<UsageSummary> {
  const params = new URLSearchParams({ from: query.from });

  if (query.apiKeyId !== undefined) {
    params.set('api_key_id', String(query.apiKeyId));
  }

  const response = await fetch(`/v1/usage?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });

  if (response.status === 401) {
    throw new UnauthorizedError();
  }

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const parsed = usageSchema.safeParse(await response.json().catch(() => undefined));

  if (!parsed.success) {
    throw new Error('The gateway returned an unexpected response');
  }

  return parsed.data;
}
