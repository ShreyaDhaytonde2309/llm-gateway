import express, { type RequestHandler, type Router } from 'express';
import type { KeyHandlers } from '../controllers/keys.controller.js';

export function createKeysRouter(adminGuard: RequestHandler, handlers: KeyHandlers): Router {
  const router = express.Router();

  router.post('/v1/keys', adminGuard, handlers.create);
  router.delete('/v1/keys/:id', adminGuard, handlers.revoke);

  return router;
}
