import { z } from 'zod';
import type { CacheStatus } from './request-log.js';

export const usageQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  api_key_id: z.coerce.number().int().positive().optional(),
});

export type UsageQuery = z.infer<typeof usageQuerySchema>;
export type UsageInterval = 'hour' | 'day';

export interface UsageFilter {
  from: Date;
  to: Date;
  apiKeyId: number | undefined;
}

export interface UsageTotals {
  requests: number;
  errors: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
  avg_latency_ms: number | null;
}

export interface ModelUsage {
  model: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
}

export interface ProviderUsage {
  provider: string | null;
  requests: number;
}

export interface CacheUsage {
  cache_status: CacheStatus;
  requests: number;
  avg_latency_ms: number | null;
}

export interface KeyUsage {
  api_key_id: number;
  email: string;
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
}

export interface UsagePoint {
  bucket: string;
  requests: number;
  errors: number;
  cost_usd: number;
  avg_latency_ms: number | null;
}

export interface UsageSummary {
  from: string;
  to: string;
  interval: UsageInterval;
  totals: UsageTotals & {
    cache_hit_rate: number | null;
    p95_latency_ms: number | null;
  };
  by_model: ModelUsage[];
  by_provider: ProviderUsage[];
  by_cache_status: CacheUsage[];
  by_key: KeyUsage[];
  timeseries: UsagePoint[];
}
