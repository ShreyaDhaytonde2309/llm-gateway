import type { Request, Response } from 'express';
import type { ZodError } from 'zod';
import type { ChatService } from '../services/chat.service.js';
import { chatRequestSchema } from '../types/chat.js';
import { pipeStream, startEventStream } from '../utils/event-stream.js';
import { HttpError } from '../utils/http-error.js';

function describeIssues(error: ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.map(String).join('.') || 'body'}: ${issue.message}`)
    .join('; ');
}

export function createChatController(service: ChatService) {
  return async (req: Request, res: Response): Promise<void> => {
    const parsed = chatRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new HttpError(400, describeIssues(parsed.error));
    }

    if (parsed.data.stream === true) {
      const stream = await service.stream(parsed.data);

      startEventStream(res);
      await pipeStream(stream, res);
      return;
    }

    res.json(await service.complete(parsed.data));
  };
}
