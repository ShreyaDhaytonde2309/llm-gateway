import express, { type RequestHandler, type Router } from 'express';

export function createUsageRouter(adminGuard: RequestHandler, handler: RequestHandler): Router {
  const router = express.Router();

  router.get('/v1/usage', adminGuard, handler);

  return router;
}
