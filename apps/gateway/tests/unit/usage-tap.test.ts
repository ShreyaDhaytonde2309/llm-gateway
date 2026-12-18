import { describe, expect, it } from 'vitest';
import { createUsageTap } from '../../src/utils/usage-tap.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function event(data: unknown): string {
  return `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
}

function run(chunks: string[], forwardUsageChunk: boolean) {
  const tap = createUsageTap(forwardUsageChunk);
  const output = chunks.map((chunk) => decoder.decode(tap.transform(encoder.encode(chunk))));

  output.push(decoder.decode(tap.flush()));

  return { text: output.join(''), usage: tap.usage() };
}

const contentChunk = event({ choices: [{ delta: { content: 'hi' } }] });
const usageChunk = event({
  choices: [],
  usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
});
const done = event('[DONE]');

describe('createUsageTap', () => {
  it('captures usage from the usage chunk', () => {
    const { usage } = run([contentChunk, usageChunk, done], true);

    expect(usage).toEqual({ prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 });
  });

  it('hides the usage only chunk when the client did not ask for it', () => {
    const { text, usage } = run([contentChunk, usageChunk, done], false);

    expect(text).toBe(contentChunk + done);
    expect(usage?.total_tokens).toBe(20);
  });

  it('forwards the usage only chunk when the client asked for it', () => {
    const { text } = run([contentChunk, usageChunk, done], true);

    expect(text).toBe(contentChunk + usageChunk + done);
  });

  it('keeps a chunk that carries both content and usage', () => {
    const mixed = event({
      choices: [{ delta: { content: 'x' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    });
    const { text, usage } = run([mixed, done], false);

    expect(text).toBe(mixed + done);
    expect(usage?.total_tokens).toBe(2);
  });

  it('handles events split across chunks', () => {
    const joined = contentChunk + usageChunk + done;
    const pieces = [joined.slice(0, 7), joined.slice(7, 60), joined.slice(60)];
    const { text, usage } = run(pieces, false);

    expect(text).toBe(contentChunk + done);
    expect(usage?.prompt_tokens).toBe(12);
  });

  it('reports no usage when the stream has none', () => {
    const { text, usage } = run([contentChunk, done], false);

    expect(text).toBe(contentChunk + done);
    expect(usage).toBeUndefined();
  });

  it('passes through events that are not valid json', () => {
    const broken = event('{not json');
    const { text, usage } = run([broken, done], false);

    expect(text).toBe(broken + done);
    expect(usage).toBeUndefined();
  });

  it('emits a trailing event that has no blank line after it', () => {
    const { text } = run([contentChunk, 'data: [DONE]'], false);

    expect(text).toBe(contentChunk + 'data: [DONE]');
  });

  it('handles windows line endings', () => {
    const crlf = `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 } })}\r\n\r\n`;
    const { text, usage } = run([crlf], false);

    expect(text).toBe('');
    expect(usage?.total_tokens).toBe(7);
  });

  it('keeps multi byte characters that are split across chunks', () => {
    const bytes = encoder.encode(contentChunk.replace('hi', 'héllo'));
    const tap = createUsageTap(true);
    const first = decoder.decode(tap.transform(bytes.slice(0, 30)));
    const second = decoder.decode(tap.transform(bytes.slice(30)));

    expect(first + second + decoder.decode(tap.flush())).toContain('héllo');
  });
});
