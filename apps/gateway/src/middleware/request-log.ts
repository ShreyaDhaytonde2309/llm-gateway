import type { RequestHandler } from 'express';
import type { RequestLogService } from '../services/request-log.service.js';
import { contextFor } from '../utils/request-context.js';

const CLIENT_CLOSED_REQUEST = 499;
const MAX_MODEL_LENGTH = 128;

export function requestLogging(service: RequestLogService): RequestHandler {
  return (_req, res, next) => {
    const startedAt = performance.now();

    res.once('close', () => {
      const context = contextFor(res);

      if (context.apiKey === undefined) {
        return;
      }

      void service.record({
        apiKeyId: context.apiKey.id,
        model: (context.model ?? 'unknown').slice(0, MAX_MODEL_LENGTH),
        provider: context.provider ?? null,
        promptTokens: context.usage?.prompt_tokens ?? null,
        completionTokens: context.usage?.completion_tokens ?? null,
        latencyMs: Math.round(performance.now() - startedAt),
        cacheStatus: context.cacheStatus ?? 'none',
        statusCode: res.writableFinished ? res.statusCode : CLIENT_CLOSED_REQUEST,
        createdAt: new Date().toISOString(),
      });
    });

    next();
  };
}
