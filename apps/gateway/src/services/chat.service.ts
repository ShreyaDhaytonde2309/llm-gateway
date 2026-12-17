import type { ExactCache } from '../cache/exact-cache.js';
import type { SemanticCache, SemanticHandle } from '../cache/semantic-cache.js';
import type { ProviderRouter } from '../providers/router.js';
import type { ChatStream } from '../providers/types.js';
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
  provider: string | undefined;
}

export type StreamResult =
  | { kind: 'cached'; body: string; usage: Usage; cacheStatus: CacheStatus }
  | {
      kind: 'live';
      stream: ChatStream;
      cacheStatus: CacheStatus;
      provider: string;
      save: (body: string) => Promise<void>;
    };

interface Lookup {
  hit: { body: string; status: CacheStatus } | undefined;
  handle: SemanticHandle | undefined;
}

const NO_USAGE: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
const NO_LOOKUP: Lookup = { hit: undefined, handle: undefined };

export class ChatService {
  constructor(
    private readonly router: ProviderRouter,
    private readonly exact: ExactCache,
    private readonly semantic: SemanticCache | undefined,
  ) {}

  async complete(request: ChatRequest, scope: CacheScope): Promise<CompletionResult> {
    const { hit, handle } = await this.find(request, scope);

    if (hit !== undefined) {
      return { body: hit.body, usage: NO_USAGE, cacheStatus: hit.status, provider: undefined };
    }

    const { provider, value: completion } = await this.router.chat(request);
    const body = JSON.stringify(completion);

    void this.persist(request, scope, handle, body);

    return {
      body,
      usage: completion.usage,
      cacheStatus: scope.bypass ? 'bypass' : 'miss',
      provider,
    };
  }

  async stream(request: ChatRequest, scope: CacheScope): Promise<StreamResult> {
    const { hit, handle } = await this.find(request, scope);

    if (hit !== undefined) {
      return { kind: 'cached', body: hit.body, usage: NO_USAGE, cacheStatus: hit.status };
    }

    const { provider, value: stream } = await this.router.chatStream(request);

    return {
      kind: 'live',
      stream,
      provider,
      cacheStatus: scope.bypass ? 'bypass' : 'miss',
      save: (body) => this.persist(request, scope, handle, body),
    };
  }

  private async find(request: ChatRequest, scope: CacheScope): Promise<Lookup> {
    if (scope.bypass) {
      return NO_LOOKUP;
    }

    const exact = await this.exact.get(scope.userId, request);

    if (exact !== undefined) {
      return { hit: { body: exact, status: 'hit' }, handle: undefined };
    }

    const semantic = await this.semantic?.lookup(scope.userId, request);

    if (semantic?.body !== undefined) {
      void this.exact.set(scope.userId, request, semantic.body);

      return {
        hit: { body: semantic.body, status: 'semantic_hit' },
        handle: semantic.handle,
      };
    }

    return { hit: undefined, handle: semantic?.handle };
  }

  private async persist(
    request: ChatRequest,
    scope: CacheScope,
    handle: SemanticHandle | undefined,
    body: string,
  ): Promise<void> {
    if (scope.bypass) {
      return;
    }

    const writes = [this.exact.set(scope.userId, request, body)];

    if (handle !== undefined && this.semantic !== undefined) {
      writes.push(this.semantic.store(handle, body));
    }

    await Promise.all(writes);
  }
}
