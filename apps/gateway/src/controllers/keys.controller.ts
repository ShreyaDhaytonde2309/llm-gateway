import type { Request, RequestHandler, Response } from 'express';
import type { ApiKeyService } from '../services/api-key.service.js';
import { createKeySchema, keyIdSchema } from '../types/keys.js';
import { HttpError } from '../utils/http-error.js';
import { parseOrThrow } from '../utils/validate.js';

export interface KeyHandlers {
  create: RequestHandler;
  revoke: RequestHandler;
}

export function createKeyController(service: ApiKeyService): KeyHandlers {
  return {
    create: async (req: Request, res: Response): Promise<void> => {
      const body = parseOrThrow(createKeySchema, req.body);
      const issued = await service.issue(body.email, body.rate_limit_per_minute);

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        id: issued.id,
        email: issued.email,
        rate_limit_per_minute: issued.rateLimitPerMinute,
        key: issued.key,
      });
    },

    revoke: async (req: Request, res: Response): Promise<void> => {
      const id = parseOrThrow(keyIdSchema, req.params.id, 'id');

      if (!(await service.revoke(id))) {
        throw new HttpError(404, 'API key not found');
      }

      res.status(204).end();
    },
  };
}
