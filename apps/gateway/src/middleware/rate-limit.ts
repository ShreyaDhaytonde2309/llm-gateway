import type { RequestHandler } from 'express';
import type { RateLimitService } from '../services/rate-limit.service.js';
import { HttpError } from '../utils/http-error.js';
import { contextFor } from '../utils/request-context.js';

export function rateLimit(service: RateLimitService): RequestHandler {
  return async (_req, res, next) => {
    const { apiKey } = contextFor(res);

    if (apiKey === undefined) {
      throw new Error('Rate limiting requires an authenticated API key');
    }

    const decision = await service.check(apiKey.id, apiKey.rateLimitPerMinute);

    if (decision === undefined) {
      next();
      return;
    }

    res.setHeader('X-RateLimit-Limit', String(decision.limit));
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSeconds));
      throw new HttpError(429, 'Rate limit exceeded');
    }

    next();
  };
}
