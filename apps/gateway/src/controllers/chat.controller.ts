import type { Request, Response } from 'express';
import type { ChatService } from '../services/chat.service.js';
import { chatRequestSchema } from '../types/chat.js';
import { wantsFreshResponse } from '../utils/cache-control.js';
import { pipeStream, startEventStream } from '../utils/event-stream.js';
import { contextFor } from '../utils/request-context.js';
import { createUsageTap } from '../utils/usage-tap.js';
import { parseOrThrow } from '../utils/validate.js';

export function createChatController(service: ChatService) {
  return async (req: Request, res: Response): Promise<void> => {
    const request = parseOrThrow(chatRequestSchema, req.body);
    const context = contextFor(res);

    if (context.apiKey === undefined) {
      throw new Error('Chat requires an authenticated API key');
    }

    const scope = {
      userId: context.apiKey.userId,
      bypass: wantsFreshResponse(req.headers['cache-control']),
    };

    context.model = request.model;

    if (request.stream === true) {
      const result = await service.stream(request, scope);

      if (result.kind === 'cached') {
        context.cacheStatus = result.cacheStatus;
        context.usage = result.usage;
        res.setHeader('X-Cache', result.cacheStatus.toUpperCase());
        startEventStream(res);
        res.end(result.body);
        return;
      }

      const tap = createUsageTap(request.stream_options?.include_usage === true);

      context.cacheStatus = result.cacheStatus;
      context.provider = result.provider;
      res.setHeader('X-Cache', result.cacheStatus.toUpperCase());
      res.setHeader('X-Provider', result.provider);
      startEventStream(res);

      let body: string | undefined;

      try {
        body = await pipeStream(result.stream, res, tap);
      } finally {
        const usage = tap.usage();

        if (usage !== undefined) {
          context.usage = usage;
        }
      }

      if (body !== undefined) {
        await result.save(body);
      }

      return;
    }

    const result = await service.complete(request, scope);

    context.cacheStatus = result.cacheStatus;

    if (result.usage !== undefined) {
      context.usage = result.usage;
    }

    if (result.provider !== undefined) {
      context.provider = result.provider;
      res.setHeader('X-Provider', result.provider);
    }

    res.setHeader('X-Cache', result.cacheStatus.toUpperCase());
    res.type('json').send(result.body);
  };
}
