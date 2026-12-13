import express, { type Express } from 'express';
import { errorHandler, notFound } from './middleware/errors.js';
import { healthRouter } from './routes/health.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(healthRouter);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
