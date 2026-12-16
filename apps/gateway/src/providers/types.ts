import type { ChatCompletion, ChatRequest } from '../types/chat.js';

export type ChatStream = NonNullable<Response['body']>;

export interface Provider {
  readonly name: string;
  chat(request: ChatRequest): Promise<ChatCompletion>;
  chatStream(request: ChatRequest): Promise<ChatStream>;
  embed(input: string): Promise<number[]>;
}
