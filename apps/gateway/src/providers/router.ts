import type { ChatCompletion, ChatRequest } from '../types/chat.js';
import { HttpError } from '../utils/http-error.js';
import { ProviderError } from './provider-error.js';
import type { ChatStream, Provider } from './types.js';

export interface Routed<T> {
  provider: string;
  value: T;
}

export class ProviderRouter {
  private readonly unhealthyUntil = new Map<Provider, number>();

  constructor(
    private readonly providers: readonly Provider[],
    private readonly cooldownMs: number,
  ) {}

  chat(request: ChatRequest): Promise<Routed<ChatCompletion>> {
    return this.route((provider) => provider.chat(request));
  }

  chatStream(request: ChatRequest): Promise<Routed<ChatStream>> {
    return this.route((provider) => provider.chatStream(request));
  }

  private async route<T>(call: (provider: Provider) => Promise<T>): Promise<Routed<T>> {
    let lastError: unknown = new HttpError(503, 'No provider configured');

    for (const provider of this.ordered()) {
      try {
        const value = await call(provider);

        this.unhealthyUntil.delete(provider);

        return { provider: provider.name, value };
      } catch (error) {
        if (!(error instanceof ProviderError) || !error.retryable) {
          throw error;
        }

        this.unhealthyUntil.set(provider, Date.now() + this.cooldownMs);
        console.error(`provider ${provider.name} failed:`, error.message);
        lastError = error;
      }
    }

    throw lastError;
  }

  private ordered(): Provider[] {
    const now = Date.now();
    const healthy: Provider[] = [];
    const cooling: Provider[] = [];

    for (const provider of this.providers) {
      if ((this.unhealthyUntil.get(provider) ?? 0) > now) {
        cooling.push(provider);
      } else {
        healthy.push(provider);
      }
    }

    return [...healthy, ...cooling];
  }
}
