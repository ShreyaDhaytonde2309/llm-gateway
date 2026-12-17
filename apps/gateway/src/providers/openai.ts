import { chatCompletionSchema, type ChatCompletion, type ChatRequest } from '../types/chat.js';
import { embeddingResponseSchema } from '../types/embedding.js';
import { isRetryableStatus, ProviderError } from './provider-error.js';
import type { ChatStream, Provider } from './types.js';

const CONNECT_TIMEOUT_MS = 60_000;
const EMBEDDING_TIMEOUT_MS = 10_000;

export class OpenAiProvider implements Provider {
  constructor(
    readonly name: string,
    private readonly apiKey: string,
    private readonly baseUrl: string,
    private readonly embeddingModel: string,
  ) {}

  async chat(request: ChatRequest): Promise<ChatCompletion> {
    const response = await this.post('/chat/completions', request, CONNECT_TIMEOUT_MS);
    const parsed = chatCompletionSchema.safeParse(await response.json().catch(() => undefined));

    if (!parsed.success) {
      throw new ProviderError('Provider returned an invalid response', true);
    }

    return parsed.data;
  }

  async chatStream(request: ChatRequest): Promise<ChatStream> {
    const response = await this.post(
      '/chat/completions',
      { ...request, stream_options: { ...request.stream_options, include_usage: true } },
      CONNECT_TIMEOUT_MS,
    );

    if (response.body === null) {
      throw new ProviderError('Provider returned an empty stream', true);
    }

    return response.body;
  }

  async embed(input: string): Promise<number[]> {
    const response = await this.post(
      '/embeddings',
      { model: this.embeddingModel, input },
      EMBEDDING_TIMEOUT_MS,
    );
    const parsed = embeddingResponseSchema.safeParse(await response.json().catch(() => undefined));
    const first = parsed.success ? parsed.data.data[0] : undefined;

    if (first === undefined) {
      throw new ProviderError('Provider returned an invalid response', true);
    }

    return first.embedding;
  }

  private async post(path: string, payload: unknown, connectTimeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, connectTimeoutMs);

    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch {
      throw new ProviderError('Provider unreachable', true);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      await response.body?.cancel();
      throw new ProviderError(
        `Provider returned status ${String(response.status)}`,
        isRetryableStatus(response.status),
      );
    }

    return response;
  }
}
