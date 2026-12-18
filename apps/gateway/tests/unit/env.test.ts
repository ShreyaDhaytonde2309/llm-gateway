import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const REQUIRED = {
  DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/db',
  REDIS_URL: 'redis://127.0.0.1:6379',
  ADMIN_API_TOKEN: 'admin',
};

const OPTIONAL = [
  'PORT',
  'OPENAI_API_KEY',
  'OPENAI_BASE_URL',
  'OPENAI_EMBEDDING_MODEL',
  'FALLBACK_API_KEY',
  'FALLBACK_BASE_URL',
  'FALLBACK_PROVIDER_NAME',
  'PROVIDER_COOLDOWN_SECONDS',
  'CHROMA_URL',
  'CACHE_TTL_SECONDS',
  'SEMANTIC_CACHE_THRESHOLD',
];

function setup(values: Record<string, string> = {}, skip: string[] = []): void {
  for (const name of OPTIONAL) {
    vi.stubEnv(name, undefined);
  }

  for (const [name, value] of Object.entries({ ...REQUIRED, ...values })) {
    vi.stubEnv(name, skip.includes(name) ? '' : value);
  }
}

async function load() {
  vi.resetModules();

  return (await import('../../src/config/env.js')).env;
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('env defaults', () => {
  it('applies the documented defaults', async () => {
    setup();

    const env = await load();

    expect(env.port).toBe(3000);
    expect(env.openai.apiKey).toBeUndefined();
    expect(env.openai.baseUrl).toBe('https://api.openai.com/v1');
    expect(env.openai.embeddingModel).toBe('text-embedding-3-small');
    expect(env.cache.ttlSeconds).toBe(3600);
    expect(env.semanticCache.threshold).toBe(0.92);
    expect(env.provider.cooldownSeconds).toBe(30);
    expect(env.chroma.url).toBeUndefined();
    expect(env.fallback).toBeUndefined();
  });

  it('treats an empty value as unset', async () => {
    setup({ OPENAI_API_KEY: '', CHROMA_URL: '' });

    const env = await load();

    expect(env.openai.apiKey).toBeUndefined();
    expect(env.chroma.url).toBeUndefined();
  });

  it('strips trailing slashes from base urls', async () => {
    setup({ OPENAI_BASE_URL: 'https://example.test/v1//' });

    expect((await load()).openai.baseUrl).toBe('https://example.test/v1');
  });
});

describe('env required values', () => {
  it.each(Object.keys(REQUIRED))('fails without %s', async (name) => {
    setup({}, [name]);

    await expect(load()).rejects.toThrow(`Missing required environment variable: ${name}`);
  });
});

describe('env validation', () => {
  it.each(['0', '70000', 'abc', '3.5'])('rejects PORT %s', async (value) => {
    setup({ PORT: value });

    await expect(load()).rejects.toThrow('Invalid PORT');
  });

  it.each(['0', '-5', '1.5', 'abc'])('rejects CACHE_TTL_SECONDS %s', async (value) => {
    setup({ CACHE_TTL_SECONDS: value });

    await expect(load()).rejects.toThrow('Invalid CACHE_TTL_SECONDS');
  });

  it.each(['0', '1.5', '-0.2', 'abc'])('rejects SEMANTIC_CACHE_THRESHOLD %s', async (value) => {
    setup({ SEMANTIC_CACHE_THRESHOLD: value });

    await expect(load()).rejects.toThrow('Invalid SEMANTIC_CACHE_THRESHOLD');
  });

  it('accepts a threshold of exactly 1', async () => {
    setup({ SEMANTIC_CACHE_THRESHOLD: '1' });

    expect((await load()).semanticCache.threshold).toBe(1);
  });

  it('rejects a zero provider cooldown', async () => {
    setup({ PROVIDER_COOLDOWN_SECONDS: '0' });

    await expect(load()).rejects.toThrow('Invalid PROVIDER_COOLDOWN_SECONDS');
  });
});

describe('env fallback provider', () => {
  it('reads a complete fallback', async () => {
    setup({
      FALLBACK_API_KEY: 'fb-key',
      FALLBACK_BASE_URL: 'https://backup.test/v1/',
      FALLBACK_PROVIDER_NAME: 'backup',
    });

    expect((await load()).fallback).toEqual({
      apiKey: 'fb-key',
      baseUrl: 'https://backup.test/v1',
      name: 'backup',
    });
  });

  it('names the fallback "fallback" by default', async () => {
    setup({ FALLBACK_API_KEY: 'fb-key', FALLBACK_BASE_URL: 'https://backup.test/v1' });

    expect((await load()).fallback?.name).toBe('fallback');
  });

  it.each([{ FALLBACK_API_KEY: 'only-key' }, { FALLBACK_BASE_URL: 'https://only.test/v1' }])(
    'rejects a half configured fallback %j',
    async (values) => {
      setup(values);

      await expect(load()).rejects.toThrow('must be set together');
    },
  );

  it.each(['openai', 'Has Space', 'UPPER', 'a'.repeat(33)])(
    'rejects the provider name %j',
    async (name) => {
      setup({
        FALLBACK_API_KEY: 'fb-key',
        FALLBACK_BASE_URL: 'https://backup.test/v1',
        FALLBACK_PROVIDER_NAME: name,
      });

      await expect(load()).rejects.toThrow('Invalid FALLBACK_PROVIDER_NAME');
    },
  );
});
