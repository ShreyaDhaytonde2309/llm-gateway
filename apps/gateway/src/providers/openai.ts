import { chatCompletionSchema, type ChatCompletion, type ChatRequest } from '../types/chat.js';
import { HttpError } from '../utils/http-error.js';
import type { ChatStream, Provider } from './types.js';

const CONNECT_TIMEOUT_MS = 60_000;

export class OpenAiProvider implements Provider {
  readonly name = 'openai';

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
  ) {}

  async chat(request: ChatRequest): Promise<ChatCompletion> {
    const response = await this.post(request);
    const parsed = chatCompletionSchema.safeParse(await response.json().catch(() => undefined));

    if (!parsed.success) {
      throw new HttpError(502, 'Provider returned an invalid response');
    }

    return parsed.data;
  }

  async chatStream(request: ChatRequest): Promise<ChatStream> {
    const response = await this.post({
      ...request,
      stream_options: { ...request.stream_options, include_usage: true },
    });

    if (response.body === null) {
      throw new HttpError(502, 'Provider returned an empty stream');
    }

    return response.body;
  }

  private async post(request: ChatRequest): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, CONNECT_TIMEOUT_MS);

    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
    } catch {
      throw new HttpError(502, 'Provider unreachable');
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError(502, `Provider returned status ${String(response.status)}`);
    }

    return response;
  }
}
