import type { Response } from 'express';
import type { ChatStream } from '../providers/types.js';
import type { UsageTap } from './usage-tap.js';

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

export async function pipeStream(stream: ChatStream, res: Response, tap: UsageTap): Promise<void> {
  const reader = stream.getReader();

  res.on('close', () => {
    void reader.cancel().catch(() => undefined);
  });

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    await write(res, tap.transform(value));
  }

  await write(res, tap.flush());
  res.end();
}
