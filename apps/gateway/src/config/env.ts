const DEFAULT_PORT = 3000;
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_CACHE_TTL_SECONDS = 3600;
const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const DEFAULT_SEMANTIC_THRESHOLD = 0.92;

function readPort(value: string | undefined): number {
  const port = Number(value ?? DEFAULT_PORT);

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${String(value)}`);
  }

  return port;
}

function readOptional(value: string | undefined): string | undefined {
  return value === undefined || value === '' ? undefined : value;
}

function readRequired(name: string): string {
  const value = readOptional(process.env[name]);

  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function readPositiveInt(name: string, fallback: number): number {
  const raw = readOptional(process.env[name]);

  if (raw === undefined) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ${name}: ${raw}`);
  }

  return value;
}

function readSimilarity(name: string, fallback: number): number {
  const raw = readOptional(process.env[name]);

  if (raw === undefined) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isFinite(value) || value <= 0 || value > 1) {
    throw new Error(`Invalid ${name}: ${raw}`);
  }

  return value;
}

export const env = {
  port: readPort(process.env.PORT),
  openai: {
    apiKey: readOptional(process.env.OPENAI_API_KEY),
    baseUrl: (readOptional(process.env.OPENAI_BASE_URL) ?? DEFAULT_OPENAI_BASE_URL).replace(
      /\/+$/,
      '',
    ),
    embeddingModel: readOptional(process.env.OPENAI_EMBEDDING_MODEL) ?? DEFAULT_EMBEDDING_MODEL,
  },
  database: {
    url: readRequired('DATABASE_URL'),
  },
  redis: {
    url: readRequired('REDIS_URL'),
  },
  admin: {
    token: readRequired('ADMIN_API_TOKEN'),
  },
  chroma: {
    url: readOptional(process.env.CHROMA_URL),
  },
  cache: {
    ttlSeconds: readPositiveInt('CACHE_TTL_SECONDS', DEFAULT_CACHE_TTL_SECONDS),
  },
  semanticCache: {
    threshold: readSimilarity('SEMANTIC_CACHE_THRESHOLD', DEFAULT_SEMANTIC_THRESHOLD),
  },
} as const;
