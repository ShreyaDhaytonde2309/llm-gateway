import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'mysql://gateway:gateway_dev_password@127.0.0.1:3306/llm_gateway?allowPublicKeyRetrieval=true';
const redisUrl = process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/15';

export default defineConfig({
  root: resolve(import.meta.dirname, '..'),
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          fileParallelism: false,
          testTimeout: 15_000,
          hookTimeout: 30_000,
          env: {
            DATABASE_URL: databaseUrl,
            REDIS_URL: redisUrl,
            ADMIN_API_TOKEN: 'integration-admin-token',
            OPENAI_API_KEY: '',
            OPENAI_BASE_URL: '',
            FALLBACK_BASE_URL: '',
            FALLBACK_API_KEY: '',
            FALLBACK_PROVIDER_NAME: '',
            CHROMA_URL: '',
            CACHE_TTL_SECONDS: '',
            PROVIDER_COOLDOWN_SECONDS: '',
          },
        },
      },
    ],
  },
});
