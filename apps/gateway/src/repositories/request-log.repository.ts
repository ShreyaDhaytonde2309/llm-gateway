import type { Pool } from 'mysql2/promise';
import type { RequestLogEntry } from '../types/request-log.js';

const INSERT_SQL = `INSERT INTO request_logs
  (api_key_id, model, provider, prompt_tokens, completion_tokens, cost_usd, latency_ms, cache_status, status_code, created_at)
VALUES
  (?, ?, ?, ?, ?, (SELECT (? * input_price_per_million + ? * output_price_per_million) / 1000000 FROM model_prices WHERE model = ?), ?, ?, ?, ?)`;

export class RequestLogRepository {
  constructor(private readonly pool: Pool) {}

  async insert(entry: RequestLogEntry): Promise<void> {
    await this.pool.execute(INSERT_SQL, [
      entry.apiKeyId,
      entry.model,
      entry.provider,
      entry.promptTokens,
      entry.completionTokens,
      entry.promptTokens,
      entry.completionTokens,
      entry.model,
      entry.latencyMs,
      entry.cacheStatus,
      entry.statusCode,
      new Date(entry.createdAt),
    ]);
  }
}
