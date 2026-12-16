import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';
import { OpenAiProvider } from './openai.js';
import type { Provider } from './types.js';

function unconfigured(): Promise<never> {
  return Promise.reject(new HttpError(503, 'No provider configured'));
}

export function createProvider(): Provider {
  const { apiKey, baseUrl, embeddingModel } = env.openai;

  if (apiKey === undefined) {
    return {
      name: 'unconfigured',
      chat: unconfigured,
      chatStream: unconfigured,
      embed: unconfigured,
    };
  }

  return new OpenAiProvider(apiKey, baseUrl, embeddingModel);
}
