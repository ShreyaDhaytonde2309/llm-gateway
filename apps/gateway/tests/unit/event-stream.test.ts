import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import type { ChatStream } from '../../src/providers/types.js';
import { pipeStream } from '../../src/utils/event-stream.js';
import { createUsageTap } from '../../src/utils/usage-tap.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function streamOf(chunks: string[]): ChatStream {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }

      controller.close();
    },
  });
}

function fakeResponse(acceptWrites = true) {
  const emitter = new EventEmitter();
  const written: Uint8Array[] = [];
  const end = vi.fn();
  const write = vi.fn((bytes: Uint8Array) => {
    written.push(bytes);

    return acceptWrites;
  });
  const res = Object.assign(emitter, { write, end }) as unknown as Response;

  return {
    res,
    emitter,
    end,
    write,
    text: () => decoder.decode(Buffer.concat(written)),
  };
}

const content = 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n';
const usage =
  'data: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":3,"total_tokens":5}}\n\n';
const done = 'data: [DONE]\n\n';

describe('pipeStream', () => {
  it('forwards every byte and returns the complete body', async () => {
    const { res, text, end } = fakeResponse();
    const body = await pipeStream(streamOf([content, done]), res, createUsageTap(true));

    expect(text()).toBe(content + done);
    expect(body).toBe(content + done);
    expect(end).toHaveBeenCalledOnce();
  });

  it('hides the usage chunk from the client and from the captured body', async () => {
    const tap = createUsageTap(false);
    const { res, text } = fakeResponse();
    const body = await pipeStream(streamOf([content, usage, done]), res, tap);

    expect(text()).toBe(content + done);
    expect(body).toBe(content + done);
    expect(tap.usage()?.total_tokens).toBe(5);
  });

  it('returns nothing for a stream that never sent DONE', async () => {
    const { res, text } = fakeResponse();
    const body = await pipeStream(streamOf([content]), res, createUsageTap(true));

    expect(text()).toBe(content);
    expect(body).toBeUndefined();
  });

  it('returns nothing when the client closed the connection', async () => {
    const { res, emitter } = fakeResponse();
    let pulls = 0;
    const stream: ChatStream = new ReadableStream({
      pull(controller) {
        pulls += 1;

        if (pulls === 1) {
          controller.enqueue(encoder.encode(content));
          return;
        }

        emitter.emit('close');
        controller.enqueue(encoder.encode(done));
        controller.close();
      },
    });

    expect(await pipeStream(stream, res, createUsageTap(true))).toBeUndefined();
  });

  it('waits for drain when the client is slow', async () => {
    const { res, emitter, write } = fakeResponse(false);
    const pending = pipeStream(streamOf([content, done]), res, createUsageTap(true));

    await vi.waitFor(() => {
      expect(write).toHaveBeenCalledTimes(1);
    });

    emitter.emit('drain');

    await vi.waitFor(() => {
      expect(write).toHaveBeenCalledTimes(2);
    });

    emitter.emit('drain');

    expect(await pending).toBe(content + done);
  });
});
