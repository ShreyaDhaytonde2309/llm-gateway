import type { Response } from 'express';
import type { ApiKeyRecord } from '../repositories/api-key.repository.js';
import type { Usage } from '../types/chat.js';
import type { CacheStatus } from '../types/request-log.js';

export interface RequestContext {
  apiKey?: ApiKeyRecord;
  model?: string;
  usage?: Usage;
  cacheStatus?: CacheStatus;
  provider?: string;
}

const contexts = new WeakMap<Response, RequestContext>();

export function contextFor(res: Response): RequestContext {
  let context = contexts.get(res);

  if (context === undefined) {
    context = {};
    contexts.set(res, context);
  }

  return context;
}
