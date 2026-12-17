import { env } from '../config/env.js';
import { OpenAiProvider } from './openai.js';
import { ProviderRouter } from './router.js';
import type { Provider } from './types.js';

const MS_PER_SECOND = 1000;

export interface Providers {
  router: ProviderRouter;
  embedder: Pick<Provider, 'embed'> | undefined;
}

export function createProviders(): Providers {
  const { apiKey, baseUrl, embeddingModel } = env.openai;
  const { fallback } = env;
  const primary =
    apiKey === undefined
      ? undefined
      : new OpenAiProvider('openai', apiKey, baseUrl, embeddingModel);
  const backup =
    fallback === undefined
      ? undefined
      : new OpenAiProvider(fallback.name, fallback.apiKey, fallback.baseUrl, embeddingModel);
  const ordered = [primary, backup].filter((provider) => provider !== undefined);

  return {
    router: new ProviderRouter(ordered, env.provider.cooldownSeconds * MS_PER_SECOND),
    embedder: primary,
  };
}
