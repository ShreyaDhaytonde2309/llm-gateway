import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { ApiKeyService } from '../services/api-key.service.js';
import { readBearerToken } from '../utils/bearer.js';
import { HttpError } from '../utils/http-error.js';
import { contextFor } from '../utils/request-context.js';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function apiKeyAuth(service: ApiKeyService): RequestHandler {
  return async (req, res, next) => {
    const token = readBearerToken(req.headers.authorization);

    if (token === undefined) {
      throw new HttpError(401, 'Missing API key');
    }

    const record = await service.authenticate(token);

    if (record === undefined) {
      throw new HttpError(401, 'Invalid API key');
    }

    contextFor(res).apiKey = record;
    next();
  };
}

export function adminAuth(expectedToken: string): RequestHandler {
  const expected = digest(expectedToken);

  return (req, _res, next) => {
    const token = readBearerToken(req.headers.authorization);

    if (token === undefined || !timingSafeEqual(digest(token), expected)) {
      throw new HttpError(401, 'Invalid admin token');
    }

    next();
  };
}
