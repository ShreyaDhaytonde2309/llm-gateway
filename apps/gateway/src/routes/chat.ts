import express, { type RequestHandler, type Router } from 'express';

export function createChatRouter(handler: RequestHandler): Router {
  const router = express.Router();

  router.post('/v1/chat/completions', handler);

  return router;
}
