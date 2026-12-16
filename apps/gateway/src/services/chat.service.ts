import type { ExactCache } from '../cache/exact-cache.js';
import type { ChatStream, Provider } from '../providers/types.js';
import type { ChatRequest, Usage } from '../types/chat.js';
import type { CacheStatus } from '../types/request-log.js';

export interface CacheScope {
  userId: number;
  bypass: boolean;
}

export interface CompletionResult {
  body: string;
  usage: Usage | undefined;
  cacheStatus: CacheStatus;
}

export type StreamResult =
  | { kind: 'cached'; body: string; usage: Usage }
  | {
      kind: 'live';
      stream: ChatStream;
      cacheStatus: CacheStatus;
      save: (body: string) => Promise<void>;
    };

const NO_USAGE: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

export class ChatService {
  constructor(
    private readonly provider: Provider,
    private readonly cache: ExactCache,
  ) {}

  async complete(request: ChatRequest, scope: CacheScope): Promise<CompletionResult> {
    if (!scope.bypass) {
      const cached = await this.cache.get(scope.userId, request);

      if (cached !== undefined) {
        return { body: cached, usage: NO_USAGE, cacheStatus: 'hit' };
      }
    }

    const completion = await this.provider.chat(request);
    const body = JSON.stringify(completion);

    if (!scope.bypass) {
      void this.cache.set(scope.userId, request, body);
    }

    return { body, usage: completion.usage, cacheStatus: scope.bypass ? 'bypass' : 'miss' };
  }

  async stream(request: ChatRequest, scope: CacheScope): Promise<StreamResult> {
    if (!scope.bypass) {
      const cached = await this.cache.get(scope.userId, request);

      if (cached !== undefined) {
        return { kind: 'cached', body: cached, usage: NO_USAGE };
      }
    }

    const stream = await this.provider.chatStream(request);

    return {
      kind: 'live',
      stream,
      cacheStatus: scope.bypass ? 'bypass' : 'miss',
      save: (body) =>
        scope.bypass ? Promise.resolve() : this.cache.set(scope.userId, request, body),
    };
  }
}
