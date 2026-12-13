import express, { type Express } from 'express';
import { createChatController } from './controllers/chat.controller.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { createProvider } from './providers/index.js';
import { createChatRouter } from './routes/chat.js';
import { healthRouter } from './routes/health.js';
import { ChatService } from './services/chat.service.js';

export function createApp(): Express {
  const app = express();
  const chatService = new ChatService(createProvider());

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(healthRouter);
  app.use(createChatRouter(createChatController(chatService)));
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
