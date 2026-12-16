import { createHash } from 'node:crypto';
import type { ChatRequest } from '../types/chat.js';
import { canonicalJson } from '../utils/canonical-json.js';

const MAX_TEXT_LENGTH = 4000;

export interface SemanticInput {
  text: string;
  paramsHash: string;
}

export function semanticInput(request: ChatRequest): SemanticInput | undefined {
  const users = request.messages.filter((message) => message.role === 'user');
  const [only] = users;

  if (users.length !== 1 || only === undefined) {
    return undefined;
  }

  if (request.messages.some((message) => message.role === 'assistant')) {
    return undefined;
  }

  const text = only.content.trim();

  if (text === '' || text.length > MAX_TEXT_LENGTH) {
    return undefined;
  }

  const skeleton = {
    ...request,
    messages: request.messages.map((message) =>
      message.role === 'user' ? { ...message, content: '' } : message,
    ),
  };

  return {
    text,
    paramsHash: createHash('sha256').update(canonicalJson(skeleton)).digest('hex'),
  };
}
