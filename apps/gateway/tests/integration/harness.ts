import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, vi } from 'vitest';
import { z } from 'zod';
import { cacheStatusSchema } from '../../src/types/request-log.js';
import { startMockProvider, type MockProvider } from './mock-provider.js';

const QUEUE_KEY = 'request_logs:queue';

const keySchema = z.object({
  id: z.number(),
  email: z.string(),
  rate_limit_per_minute: z.number(),
  key: z.string(),
});

const logSchema = z.object({
  apiKeyId: z.number(),
  model: z.string(),
  provider: z.string().nullable(),
  promptTokens: z.number().nullable(),
  completionTokens: z.number().nullable(),
  latencyMs: z.number(),
  cacheStatus: cacheStatusSchema,
  statusCode: z.number(),
  createdAt: z.string(),
});

export type TestKey = z.infer<typeof keySchema>;
export type LoggedRequest = z.infer<typeof logSchema>;

export interface HarnessOptions {
  backup?: boolean;
  cooldownSeconds?: number;
}

export interface ChatBody {
  model?: string;
  messages?: { role: string; content: string }[];
  stream?: boolean;
  [field: string]: unknown;
}

export interface Harness {
  baseUrl: string;
  adminToken: string;
  primary: MockProvider;
  backup: MockProvider | undefined;
  createKey: (options?: { rateLimitPerMinute?: number; email?: string }) => Promise<TestKey>;
  chat: (key: string, body?: ChatBody, headers?: Record<string, string>) => Promise<Response>;
  admin: (path: string, init?: RequestInit) => Promise<Response>;
  collectLogs: (expected: number) => Promise<LoggedRequest[]>;
  persistLogs: (entries: LoggedRequest[]) => Promise<void>;
  cachedKeys: () => Promise<string[]>;
  query: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
}

export function chatBody(
  content = 'What is the capital of France?',
  extra: ChatBody = {},
): ChatBody {
  return {
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content }],
    ...extra,
  };
}

function assertSafeRedis(): void {
  const database = new URL(process.env.REDIS_URL ?? '').pathname.replace('/', '');

  if (database === '' || database === '0') {
    throw new Error(
      'Integration tests flush Redis, so REDIS_URL must name a database other than 0',
    );
  }
}

export async function startHarness(options: HarnessOptions = {}): Promise<Harness> {
  assertSafeRedis();

  const primary = await startMockProvider('openai');
  const backup = options.backup === true ? await startMockProvider('backup') : undefined;

  process.env.OPENAI_API_KEY = 'primary-provider-key';
  process.env.OPENAI_BASE_URL = primary.baseUrl;

  if (backup !== undefined) {
    process.env.FALLBACK_API_KEY = 'backup-provider-key';
    process.env.FALLBACK_BASE_URL = backup.baseUrl;
    process.env.FALLBACK_PROVIDER_NAME = 'backup';
  }

  if (options.cooldownSeconds !== undefined) {
    process.env.PROVIDER_COOLDOWN_SECONDS = String(options.cooldownSeconds);
  }

  const { createApp } = await import('../../src/app.js');
  const { pool } = await import('../../src/db/pool.js');
  const { redis } = await import('../../src/redis/client.js');
  const { RequestLogRepository } = await import('../../src/repositories/request-log.repository.js');

  await redis.connect();
  await redis.flushDb();

  const server: Server = await new Promise((resolve) => {
    const listening = createApp().listen(0, '127.0.0.1', () => {
      resolve(listening);
    });
  });
  const baseUrl = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const adminToken = process.env.ADMIN_API_TOKEN ?? '';
  const created: TestKey[] = [];

  const admin: Harness['admin'] = (path, init = {}) => {
    const headers = new Headers(init.headers);

    headers.set('Authorization', `Bearer ${adminToken}`);
    headers.set('Content-Type', 'application/json');

    return fetch(`${baseUrl}${path}`, { ...init, headers });
  };

  return {
    baseUrl,
    adminToken,
    primary,
    backup,

    async createKey(keyOptions = {}) {
      const email = keyOptions.email ?? `it-${randomUUID()}@example.test`;
      const response = await admin('/v1/keys', {
        method: 'POST',
        body: JSON.stringify({
          email,
          ...(keyOptions.rateLimitPerMinute === undefined
            ? {}
            : { rate_limit_per_minute: keyOptions.rateLimitPerMinute }),
        }),
      });
      const key = keySchema.parse(await response.json());

      created.push(key);

      return key;
    },

    chat(key, body = chatBody(), headers = {}) {
      return fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
    },

    admin,

    async collectLogs(expected) {
      await vi.waitFor(
        async () => {
          expect(await redis.lLen(QUEUE_KEY)).toBeGreaterThanOrEqual(expected);
        },
        { timeout: 5000, interval: 25 },
      );

      const raw = await redis.lRange(QUEUE_KEY, 0, -1);

      await redis.del(QUEUE_KEY);

      return raw.map((text) => logSchema.parse(JSON.parse(text))).reverse();
    },

    async persistLogs(entries) {
      const repository = new RequestLogRepository(pool);

      for (const entry of entries) {
        await repository.insert(entry);
      }
    },

    cachedKeys() {
      return redis.keys('cache:v1:*');
    },

    async query<T>(sql: string, params: unknown[] = []) {
      const [rows] = await pool.query(sql, params);

      return rows as T[];
    },

    async reset() {
      await redis.flushDb();
      primary.reset();
      backup?.reset();
    },

    async close() {
      const ids = created.map((key) => key.id);
      const emails = created.map((key) => key.email);

      if (ids.length > 0) {
        await pool.query('DELETE FROM request_logs WHERE api_key_id IN (?)', [ids]);
        await pool.query('DELETE FROM api_keys WHERE id IN (?)', [ids]);
        await pool.query('DELETE FROM users WHERE email IN (?)', [emails]);
      }

      await redis.flushDb();
      await new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      });
      await Promise.all([pool.end(), redis.close(), primary.close(), backup?.close()]);
    },
  };
}
