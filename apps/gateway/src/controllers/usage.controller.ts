import type { Request, RequestHandler, Response } from 'express';
import type { UsageService } from '../services/usage.service.js';
import { usageQuerySchema } from '../types/usage.js';
import { parseOrThrow } from '../utils/validate.js';

export function createUsageController(service: UsageService): RequestHandler {
  return async (req: Request, res: Response): Promise<void> => {
    const query = parseOrThrow(usageQuerySchema, req.query, 'query');
    const summary = await service.summarize(query);

    res.setHeader('Cache-Control', 'no-store');
    res.json(summary);
  };
}
