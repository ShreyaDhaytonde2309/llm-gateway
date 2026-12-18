import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  path: string;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

export type Handler = (request: RecordedRequest, res: ServerResponse) => void;

export interface MockProvider {
  name: string;
  baseUrl: string;
  requests: RecordedRequest[];
  respondWith: (handler: Handler) => void;
  reset: () => void;
  close: () => Promise<void>;
}

export const USAGE = { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 };

function sse(data: unknown): string {
  return `data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`;
}

export function completionHandler(name: string): Handler {
  return ({ body }, res) => {
    const model = typeof body.model === 'string' ? body.model : 'unknown';

    if (body.stream === true) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(
        sse({
          id: `chunk-${name}`,
          model,
          choices: [{ delta: { content: `reply from ${name}` } }],
        }),
      );
      res.write(sse({ id: `chunk-${name}`, model, choices: [], usage: USAGE }));
      res.end(sse('[DONE]'));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        id: `completion-${name}`,
        object: 'chat.completion',
        model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: `reply from ${name}` },
            finish_reason: 'stop',
          },
        ],
        usage: USAGE,
      }),
    );
  };
}

export function failWith(status: number): Handler {
  return (_request, res) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: `status ${String(status)}` } }));
  };
}

function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];

    req.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
  });
}

export async function startMockProvider(name: string): Promise<MockProvider> {
  const requests: RecordedRequest[] = [];
  let handler = completionHandler(name);

  const server = createServer((req, res) => {
    void readBody(req).then((body) => {
      const recorded: RecordedRequest = {
        path: req.url ?? '',
        authorization: req.headers.authorization,
        body,
      };

      requests.push(recorded);
      handler(recorded, res);
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const { port } = server.address() as AddressInfo;

  return {
    name,
    baseUrl: `http://127.0.0.1:${String(port)}/v1`,
    requests,
    respondWith: (next) => {
      handler = next;
    },
    reset: () => {
      requests.length = 0;
      handler = completionHandler(name);
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
