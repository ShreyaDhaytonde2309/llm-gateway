import { setTimeout as sleep } from 'node:timers/promises';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { RequestLogQueue } from '../queue/request-log-queue.js';
import { createRedisClient } from '../redis/create-client.js';
import { RequestLogRepository } from '../repositories/request-log.repository.js';
import { requestLogSchema } from '../types/request-log.js';

const CLAIM_TIMEOUT_SECONDS = 2;
const RETRY_DELAY_MS = 2000;

const redis = createRedisClient(env.redis.url, true);
const queue = new RequestLogQueue(redis);
const repository = new RequestLogRepository(pool);

let running = true;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function handleEntry(raw: string): Promise<void> {
  const parsed = requestLogSchema.safeParse(parseJson(raw));

  if (!parsed.success) {
    console.error('request log rejected:', parsed.error.issues[0]?.message ?? 'invalid payload');
    await queue.reject(raw);
    return;
  }

  while (running) {
    try {
      await repository.insert(parsed.data);
      await queue.ack(raw);
      return;
    } catch (error) {
      console.error('request log insert failed:', error instanceof Error ? error.message : error);
      await sleep(RETRY_DELAY_MS);
    }
  }
}

async function run(): Promise<void> {
  await redis.connect();

  const recovered = await queue.recover();

  console.log(`log worker started, recovered ${String(recovered)} unfinished entries`);

  while (running) {
    let raw: string | null;

    try {
      raw = await queue.claim(CLAIM_TIMEOUT_SECONDS);
    } catch (error) {
      console.error('request log claim failed:', error instanceof Error ? error.message : error);
      await sleep(RETRY_DELAY_MS);
      continue;
    }

    if (raw !== null) {
      await handleEntry(raw);
    }
  }

  await Promise.allSettled([pool.end(), redis.close()]);
  console.log('log worker stopped');
}

function stop(signal: string): void {
  console.log(`${signal} received, stopping log worker`);
  running = false;
}

process.on('SIGINT', () => {
  stop('SIGINT');
});

process.on('SIGTERM', () => {
  stop('SIGTERM');
});

await run();
