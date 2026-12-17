import express, { type Express } from 'express';
import { ExactCache } from './cache/exact-cache.js';
import { createSemanticCache } from './cache/index.js';
import { env } from './config/env.js';
import { createChatController } from './controllers/chat.controller.js';
import { createKeyController } from './controllers/keys.controller.js';
import { createUsageController } from './controllers/usage.controller.js';
import { pool } from './db/pool.js';
import { adminAuth, apiKeyAuth } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { rateLimit } from './middleware/rate-limit.js';
import { requestLogging } from './middleware/request-log.js';
import { createProviders } from './providers/index.js';
import { RequestLogQueue } from './queue/request-log-queue.js';
import { redis } from './redis/client.js';
import { TokenBucketLimiter } from './redis/token-bucket-limiter.js';
import { ApiKeyRepository } from './repositories/api-key.repository.js';
import { UsageRepository } from './repositories/usage.repository.js';
import { createChatRouter } from './routes/chat.js';
import { healthRouter } from './routes/health.js';
import { createKeysRouter } from './routes/keys.js';
import { createUsageRouter } from './routes/usage.js';
import { ApiKeyService } from './services/api-key.service.js';
import { ChatService } from './services/chat.service.js';
import { RateLimitService } from './services/rate-limit.service.js';
import { RequestLogService } from './services/request-log.service.js';
import { UsageService } from './services/usage.service.js';

export function createApp(): Express {
  const app = express();
  const apiKeyService = new ApiKeyService(new ApiKeyRepository(pool));
  const { router, embedder } = createProviders();
  const chatService = new ChatService(
    router,
    new ExactCache(redis, env.cache.ttlSeconds),
    createSemanticCache(embedder),
  );
  const usageService = new UsageService(new UsageRepository(pool));
  const adminGuard = adminAuth(env.admin.token);
  const requestLogService = new RequestLogService(new RequestLogQueue(redis));
  const rateLimitService = new RateLimitService(new TokenBucketLimiter(redis));

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(healthRouter);
  app.use(createKeysRouter(adminGuard, createKeyController(apiKeyService)));
  app.use(createUsageRouter(adminGuard, createUsageController(usageService)));
  app.use(
    createChatRouter(
      [apiKeyAuth(apiKeyService), requestLogging(requestLogService), rateLimit(rateLimitService)],
      createChatController(chatService),
    ),
  );
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
