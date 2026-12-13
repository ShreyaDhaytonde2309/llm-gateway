import type { ChatStream, Provider } from '../providers/types.js';
import type { ChatCompletion, ChatRequest } from '../types/chat.js';

export class ChatService {
  constructor(private readonly provider: Provider) {}

  complete(request: ChatRequest): Promise<ChatCompletion> {
    return this.provider.chat(request);
  }

  stream(request: ChatRequest): Promise<ChatStream> {
    return this.provider.chatStream(request);
  }
}
