import express, { type RequestHandler, type Router } from 'express';

export function createChatRouter(guards: RequestHandler[], handler: RequestHandler): Router {
  const router = express.Router();

  router.post('/v1/chat/completions', ...guards, handler);

  return router;
}
