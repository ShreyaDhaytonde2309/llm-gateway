import express, { type RequestHandler, type Router } from 'express';

export function createChatRouter(guard: RequestHandler, handler: RequestHandler): Router {
  const router = express.Router();

  router.post('/v1/chat/completions', guard, handler);

  return router;
}
