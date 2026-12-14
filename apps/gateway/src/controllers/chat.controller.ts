import type { Request, Response } from 'express';
import type { ChatService } from '../services/chat.service.js';
import { chatRequestSchema } from '../types/chat.js';
import { pipeStream, startEventStream } from '../utils/event-stream.js';
import { parseOrThrow } from '../utils/validate.js';

export function createChatController(service: ChatService) {
  return async (req: Request, res: Response): Promise<void> => {
    const request = parseOrThrow(chatRequestSchema, req.body);

    if (request.stream === true) {
      const stream = await service.stream(request);

      startEventStream(res);
      await pipeStream(stream, res);
      return;
    }

    res.json(await service.complete(request));
  };
}
