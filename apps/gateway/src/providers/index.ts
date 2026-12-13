import { env } from '../config/env.js';
import { HttpError } from '../utils/http-error.js';
import { OpenAiProvider } from './openai.js';
import type { Provider } from './types.js';

export function createProvider(): Provider {
  const { apiKey, baseUrl } = env.openai;

  if (apiKey === undefined) {
    return {
      name: 'unconfigured',
      chat: () => Promise.reject(new HttpError(503, 'No provider configured')),
    };
  }

  return new OpenAiProvider(apiKey, baseUrl);
}
