import { chatCompletionSchema, type ChatCompletion, type ChatRequest } from '../types/chat.js';
import { HttpError } from '../utils/http-error.js';
import type { Provider } from './types.js';

const REQUEST_TIMEOUT_MS = 60_000;

export class OpenAiProvider implements Provider {
  readonly name = 'openai';

  constructor(
    private readonly apiKey: string,
    private readonly baseUrl: string,
  ) {}

  async chat(request: ChatRequest): Promise<ChatCompletion> {
    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new HttpError(502, 'Provider unreachable');
    }

    if (!response.ok) {
      throw new HttpError(502, `Provider returned status ${String(response.status)}`);
    }

    const parsed = chatCompletionSchema.safeParse(await response.json().catch(() => undefined));

    if (!parsed.success) {
      throw new HttpError(502, 'Provider returned an invalid response');
    }

    return parsed.data;
  }
}
