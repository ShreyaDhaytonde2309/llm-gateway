import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/http-error.js';

function clientErrorStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) {
    return undefined;
  }

  const { status } = error;

  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export function notFound(_req: Request, res: Response): void {
  res.status(404).json({ error: { message: 'Not found' } });
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof HttpError) {
    if (error.status >= 500) {
      console.error(error);
    }

    res.status(error.status).json({ error: { message: error.message } });
    return;
  }

  const status = clientErrorStatus(error);

  if (status !== undefined) {
    res.status(status).json({ error: { message: 'Invalid request' } });
    return;
  }

  console.error(error);
  res.status(500).json({ error: { message: 'Internal server error' } });
}
