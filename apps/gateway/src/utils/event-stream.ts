import type { Response } from 'express';
import type { ChatStream } from '../providers/types.js';
import type { UsageTap } from './usage-tap.js';

const MAX_CAPTURE_BYTES = 1_048_576;
const DONE_PATTERN = /data: ?\[DONE\]\s*$/;

function waitForDrain(res: Response): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };

    res.once('drain', done);
    res.once('close', done);
  });
}

async function write(res: Response, bytes: Uint8Array): Promise<void> {
  if (bytes.length === 0) {
    return;
  }

  if (!res.write(bytes)) {
    await waitForDrain(res);
  }
}

export function startEventStream(res: Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

export async function pipeStream(
  stream: ChatStream,
  res: Response,
  tap: UsageTap,
): Promise<string | undefined> {
  const reader = stream.getReader();
  const captured: Uint8Array[] = [];
  const state = { size: 0, clientClosed: false };

  res.on('close', () => {
    state.clientClosed = true;
    void reader.cancel().catch(() => undefined);
  });

  async function forward(bytes: Uint8Array): Promise<void> {
    state.size += bytes.length;

    if (state.size <= MAX_CAPTURE_BYTES) {
      captured.push(bytes);
    }

    await write(res, bytes);
  }

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    await forward(tap.transform(value));
  }

  await forward(tap.flush());

  const complete = !state.clientClosed && state.size <= MAX_CAPTURE_BYTES;

  res.end();

  if (!complete) {
    return undefined;
  }

  const text = Buffer.concat(captured).toString('utf8');

  return DONE_PATTERN.test(text) ? text : undefined;
}
