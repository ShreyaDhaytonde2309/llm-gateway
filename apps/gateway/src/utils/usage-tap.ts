import { streamChunkSchema, type Usage } from '../types/chat.js';

export interface UsageTap {
  transform(chunk: Uint8Array): Uint8Array;
  flush(): Uint8Array;
  usage(): Usage | undefined;
}

const EVENT_BOUNDARY = /\r?\n\r?\n/;
const LINE_BREAK = /\r?\n/;
const DONE_MARKER = '[DONE]';

function readData(event: string): string | undefined {
  const lines = event
    .split(LINE_BREAK)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''));

  return lines.length === 0 ? undefined : lines.join('\n');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function createUsageTap(forwardUsageChunk: boolean): UsageTap {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  let captured: Usage | undefined;

  function handle(event: string): string {
    const data = readData(event);

    if (data === undefined || data === DONE_MARKER) {
      return event;
    }

    const chunk = streamChunkSchema.safeParse(parseJson(data));

    if (!chunk.success || chunk.data.usage === undefined || chunk.data.usage === null) {
      return event;
    }

    captured = chunk.data.usage;

    const usageOnly = chunk.data.choices?.length === 0;

    return usageOnly && !forwardUsageChunk ? '' : event;
  }

  return {
    transform(chunk) {
      buffer += decoder.decode(chunk, { stream: true });

      let output = '';
      let match = EVENT_BOUNDARY.exec(buffer);

      while (match !== null) {
        const end = match.index + match[0].length;

        output += handle(buffer.slice(0, end));
        buffer = buffer.slice(end);
        match = EVENT_BOUNDARY.exec(buffer);
      }

      return encoder.encode(output);
    },

    flush() {
      const rest = buffer + decoder.decode();

      buffer = '';

      return encoder.encode(rest === '' ? '' : handle(rest));
    },

    usage() {
      return captured;
    },
  };
}
