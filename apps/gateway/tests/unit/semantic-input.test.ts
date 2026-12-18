import { describe, expect, it } from 'vitest';
import { semanticInput } from '../../src/cache/semantic-input.js';
import type { ChatRequest } from '../../src/types/chat.js';

function request(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'What is the capital of France?' }],
    ...overrides,
  };
}

describe('semanticInput', () => {
  it('returns the trimmed user text for a one turn prompt', () => {
    const input = semanticInput(
      request({ messages: [{ role: 'user', content: '  What is the capital of France?  ' }] }),
    );

    expect(input?.text).toBe('What is the capital of France?');
  });

  it('allows a system message before the user message', () => {
    const input = semanticInput(
      request({
        messages: [
          { role: 'system', content: 'Answer briefly.' },
          { role: 'user', content: 'Hello there' },
        ],
      }),
    );

    expect(input?.text).toBe('Hello there');
  });

  it('skips conversations with an assistant turn', () => {
    const input = semanticInput(
      request({
        messages: [
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Hello' },
          { role: 'user', content: 'And now?' },
        ],
      }),
    );

    expect(input).toBeUndefined();
  });

  it('skips requests with several user messages', () => {
    const input = semanticInput(
      request({
        messages: [
          { role: 'user', content: 'One' },
          { role: 'user', content: 'Two' },
        ],
      }),
    );

    expect(input).toBeUndefined();
  });

  it('skips empty and oversized prompts', () => {
    expect(
      semanticInput(request({ messages: [{ role: 'user', content: '   ' }] })),
    ).toBeUndefined();
    expect(
      semanticInput(request({ messages: [{ role: 'user', content: 'x'.repeat(4001) }] })),
    ).toBeUndefined();
  });

  it('gives the same params hash for different user text', () => {
    const first = semanticInput(
      request({ messages: [{ role: 'user', content: 'First question' }] }),
    );
    const second = semanticInput(
      request({ messages: [{ role: 'user', content: 'Another question' }] }),
    );

    expect(first?.paramsHash).toBe(second?.paramsHash);
  });

  it.each([
    ['model', { model: 'gpt-4o' }],
    ['temperature', { temperature: 0.2 }],
    [
      'system prompt',
      {
        messages: [
          { role: 'system', content: 'Be terse.' },
          { role: 'user', content: 'What is the capital of France?' },
        ],
      },
    ],
  ] as const)('changes the params hash when the %s changes', (_name, overrides) => {
    const base = semanticInput(request());
    const changed = semanticInput(request(overrides as Partial<ChatRequest>));

    expect(changed?.paramsHash).not.toBe(base?.paramsHash);
  });
});
