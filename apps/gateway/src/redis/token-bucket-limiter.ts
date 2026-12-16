import { z } from 'zod';
import type { RedisClient } from './create-client.js';

const WINDOW_MS = 60_000;

const SCRIPT = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
local capacity = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local refill = capacity / window

local data = redis.call('HMGET', KEYS[1], 'tokens', 'updated')
local tokens = tonumber(data[1])
local updated = tonumber(data[2])

if tokens == nil or updated == nil then
  tokens = capacity
  updated = now
end

tokens = math.min(capacity, tokens + math.max(0, now - updated) * refill)

local allowed = 0
local retry = 0

if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
else
  retry = math.ceil((1 - tokens) / refill)
end

redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'updated', tostring(now))
redis.call('PEXPIRE', KEYS[1], window + 1000)

return { allowed, math.floor(tokens), retry }
`;

const replySchema = z.tuple([z.number(), z.number(), z.number()]);

export interface BucketResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class TokenBucketLimiter {
  constructor(private readonly redis: RedisClient) {}

  async consume(id: number, limitPerMinute: number): Promise<BucketResult> {
    const reply = await this.redis.eval(SCRIPT, {
      keys: [`ratelimit:key:${String(id)}`],
      arguments: [String(limitPerMinute), String(WINDOW_MS)],
    });
    const [allowed, remaining, retryMs] = replySchema.parse(reply);

    return {
      allowed: allowed === 1,
      remaining,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }
}
