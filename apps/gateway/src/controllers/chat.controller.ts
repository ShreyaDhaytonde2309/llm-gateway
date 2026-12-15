import type { Request, Response } from 'express';
import type { ChatService } from '../services/chat.service.js';
import { chatRequestSchema } from '../types/chat.js';
import { pipeStream, startEventStream } from '../utils/event-stream.js';
import { contextFor } from '../utils/request-context.js';
import { createUsageTap } from '../utils/usage-tap.js';
import { parseOrThrow } from '../utils/validate.js';

export function createChatController(service: ChatService) {
  return async (req: Request, res: Response): Promise<void> => {
    const request = parseOrThrow(chatRequestSchema, req.body);
    const context = contextFor(res);

    context.model = request.model;

    if (request.stream === true) {
      const stream = await service.stream(request);
      const tap = createUsageTap(request.stream_options?.include_usage === true);

      startEventStream(res);

      try {
        await pipeStream(stream, res, tap);
      } finally {
        const usage = tap.usage();

        if (usage !== undefined) {
          context.usage = usage;
        }
      }

      return;
    }

    const completion = await service.complete(request);

    if (completion.usage !== undefined) {
      context.usage = completion.usage;
    }

    res.json(completion);
  };
}
