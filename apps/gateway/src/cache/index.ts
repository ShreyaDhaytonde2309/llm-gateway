import { env } from '../config/env.js';
import type { Provider } from '../providers/types.js';
import { SemanticCache } from './semantic-cache.js';

const MAX_COLLECTION_NAME_LENGTH = 63;

function collectionNameFor(model: string): string {
  return `semantic_cache_${model.replace(/[^a-zA-Z0-9_-]/g, '_')}`
    .slice(0, MAX_COLLECTION_NAME_LENGTH)
    .replace(/[^a-zA-Z0-9]+$/, '');
}

export function createSemanticCache(
  embedder: Pick<Provider, 'embed'> | undefined,
): SemanticCache | undefined {
  const { url } = env.chroma;

  if (url === undefined || embedder === undefined) {
    return undefined;
  }

  return new SemanticCache(embedder, {
    url,
    collectionName: collectionNameFor(env.openai.embeddingModel),
    ttlSeconds: env.cache.ttlSeconds,
    threshold: env.semanticCache.threshold,
  });
}
