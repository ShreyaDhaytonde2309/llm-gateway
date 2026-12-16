import type { TokenBucketLimiter } from '../redis/token-bucket-limiter.js';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export class RateLimitService {
  constructor(private readonly limiter: TokenBucketLimiter) {}

  async check(apiKeyId: number, limitPerMinute: number): Promise<RateLimitDecision | undefined> {
    try {
      const result = await this.limiter.consume(apiKeyId, limitPerMinute);

      return { ...result, limit: limitPerMinute };
    } catch (error) {
      console.error('rate limiter unavailable:', error instanceof Error ? error.message : error);
      return undefined;
    }
  }
}
