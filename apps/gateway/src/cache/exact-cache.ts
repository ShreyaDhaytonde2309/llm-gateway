import { createHash } from 'node:crypto';
import type { RedisClient } from '../redis/create-client.js';
import type { ChatRequest } from '../types/chat.js';
import { canonicalJson } from '../utils/canonical-json.js';

const KEY_PREFIX = 'cache:v1';
const MAX_CACHED_BYTES = 1_048_576;

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class ExactCache {
  constructor(
    private readonly redis: RedisClient,
    private readonly ttlSeconds: number,
  ) {}

  async get(userId: number, request: ChatRequest): Promise<string | undefined> {
    try {
      const value = await this.redis.get(this.key(userId, request));

      return value ?? undefined;
    } catch (error) {
      console.error('cache read failed:', describe(error));
      return undefined;
    }
  }

  async set(userId: number, request: ChatRequest, body: string): Promise<void> {
    if (Buffer.byteLength(body) > MAX_CACHED_BYTES) {
      return;
    }

    try {
      await this.redis.set(this.key(userId, request), body, {
        expiration: { type: 'EX', value: this.ttlSeconds },
      });
    } catch (error) {
      console.error('cache write failed:', describe(error));
    }
  }

  private key(userId: number, request: ChatRequest): string {
    const digest = createHash('sha256').update(canonicalJson(request)).digest('hex');

    return `${KEY_PREFIX}:${String(userId)}:${digest}`;
  }
}
