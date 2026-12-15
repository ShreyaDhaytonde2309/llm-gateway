import type { RedisClient } from '../redis/create-client.js';
import type { RequestLogEntry } from '../types/request-log.js';

const QUEUE_KEY = 'request_logs:queue';
const PROCESSING_KEY = 'request_logs:processing';
const DEAD_KEY = 'request_logs:dead';

export class RequestLogQueue {
  constructor(private readonly redis: RedisClient) {}

  async enqueue(entry: RequestLogEntry): Promise<void> {
    await this.redis.lPush(QUEUE_KEY, JSON.stringify(entry));
  }

  async claim(timeoutSeconds: number): Promise<string | null> {
    return this.redis.blMove(QUEUE_KEY, PROCESSING_KEY, 'RIGHT', 'LEFT', timeoutSeconds);
  }

  async ack(raw: string): Promise<void> {
    await this.redis.lRem(PROCESSING_KEY, 1, raw);
  }

  async reject(raw: string): Promise<void> {
    await this.redis.multi().lPush(DEAD_KEY, raw).lRem(PROCESSING_KEY, 1, raw).exec();
  }

  async recover(): Promise<number> {
    let recovered = 0;

    while ((await this.redis.lMove(PROCESSING_KEY, QUEUE_KEY, 'RIGHT', 'RIGHT')) !== null) {
      recovered += 1;
    }

    return recovered;
  }
}
