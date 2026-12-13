import type { ChatCompletion, ChatRequest } from '../types/chat.js';

export interface Provider {
  readonly name: string;
  chat(request: ChatRequest): Promise<ChatCompletion>;
}
