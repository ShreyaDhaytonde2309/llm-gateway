import type { Response } from 'express';
import type { ChatStream } from '../providers/types.js';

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

export function startEventStream(res: Response): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

export async function pipeStream(stream: ChatStream, res: Response): Promise<void> {
  const reader = stream.getReader();

  res.on('close', () => {
    void reader.cancel().catch(() => undefined);
  });

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (!res.write(value)) {
      await waitForDrain(res);
    }
  }

  res.end();
}
