import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuth, apiKeyAuth } from '../../src/middleware/auth.js';
import { errorHandler, notFound } from '../../src/middleware/errors.js';
import { rateLimit } from '../../src/middleware/rate-limit.js';
import type { ApiKeyService } from '../../src/services/api-key.service.js';
import type { RateLimitService } from '../../src/services/rate-limit.service.js';
import { HttpError } from '../../src/utils/http-error.js';
import { contextFor } from '../../src/utils/request-context.js';

function request(authorization?: string): Request {
  return { headers: authorization === undefined ? {} : { authorization } } as unknown as Request;
}

function response() {
  const json = vi.fn();
  const setHeader = vi.fn();
  const status = vi.fn(() => ({ json }));
  const res = { status, setHeader, headersSent: false } as unknown as Response;

  return { res, json, status, setHeader };
}

async function failure(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }

  return undefined;
}

describe('adminAuth', () => {
  const guard = adminAuth('secret-token');

  it('lets the right token through', () => {
    const next = vi.fn();

    guard(request('Bearer secret-token'), response().res, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it.each([undefined, 'Bearer wrong', 'Bearer secret-token-extra', 'Basic secret-token', 'Bearer'])(
    'rejects %j with 401',
    async (header) => {
      const error = await failure(() => guard(request(header), response().res, vi.fn()));

      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(401);
    },
  );
});

describe('apiKeyAuth', () => {
  function service(found: { id: number; userId: number; rateLimitPerMinute: number } | undefined) {
    return { authenticate: vi.fn(() => Promise.resolve(found)) } as unknown as ApiKeyService;
  }

  it('stores the key record in the request context', async () => {
    const record = { id: 3, userId: 8, rateLimitPerMinute: 60 };
    const { res } = response();
    const next = vi.fn();

    await apiKeyAuth(service(record))(request('Bearer lgw_abc'), res, next);

    expect(contextFor(res).apiKey).toEqual(record);
    expect(next).toHaveBeenCalledOnce();
  });

  it('rejects a missing key', async () => {
    const error = await failure(() =>
      apiKeyAuth(service(undefined))(request(), response().res, vi.fn()),
    );

    expect((error as HttpError).message).toBe('Missing API key');
    expect((error as HttpError).status).toBe(401);
  });

  it('rejects an unknown key', async () => {
    const error = await failure(() =>
      apiKeyAuth(service(undefined))(request('Bearer lgw_unknown'), response().res, vi.fn()),
    );

    expect((error as HttpError).message).toBe('Invalid API key');
  });
});

describe('rateLimit', () => {
  function limited(decision: Awaited<ReturnType<RateLimitService['check']>>) {
    const check = vi.fn(() => Promise.resolve(decision));
    const service = { check } as unknown as RateLimitService;
    const harness = response();

    contextFor(harness.res).apiKey = { id: 5, userId: 1, rateLimitPerMinute: 10 };

    return { handler: rateLimit(service), check, ...harness };
  }

  it('sets the headers and continues when allowed', async () => {
    const { handler, res, setHeader, check } = limited({
      allowed: true,
      limit: 10,
      remaining: 9,
      retryAfterSeconds: 0,
    });
    const next = vi.fn();

    await handler(request(), res, next);

    expect(check).toHaveBeenCalledWith(5, 10);
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Limit', '10');
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Remaining', '9');
    expect(next).toHaveBeenCalledOnce();
  });

  it('answers 429 with Retry-After when refused', async () => {
    const { handler, res, setHeader } = limited({
      allowed: false,
      limit: 10,
      remaining: 0,
      retryAfterSeconds: 6,
    });
    const error = await failure(() => handler(request(), res, vi.fn()));

    expect((error as HttpError).status).toBe(429);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '6');
  });

  it('lets the request through when the limiter is unavailable', async () => {
    const { handler, res, setHeader } = limited(undefined);
    const next = vi.fn();

    await handler(request(), res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(setHeader).not.toHaveBeenCalled();
  });

  it('refuses to run without an authenticated key', async () => {
    const service = { check: vi.fn() } as unknown as RateLimitService;
    const error = await failure(() => rateLimit(service)(request(), response().res, vi.fn()));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(HttpError);
  });
});

describe('error handling', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers 404 for unknown routes', () => {
    const { res, status, json } = response();

    notFound(request(), res);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({ error: { message: 'Not found' } });
  });

  it('turns an HttpError into its status and message', () => {
    const { res, status, json } = response();

    errorHandler(new HttpError(429, 'Slow down'), request(), res, vi.fn());

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith({ error: { message: 'Slow down' } });
  });

  it('hides the details of a client error from the body parser', () => {
    const { res, status, json } = response();

    errorHandler(
      Object.assign(new Error('Unexpected token'), { status: 400 }),
      request(),
      res,
      vi.fn(),
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({ error: { message: 'Invalid request' } });
  });

  it('hides the details of an unexpected error', () => {
    const { res, status, json } = response();

    errorHandler(new Error('secret detail'), request(), res, vi.fn());

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ error: { message: 'Internal server error' } });
  });

  it('does not treat a server status on a plain error as a client error', () => {
    const { res, status } = response();

    errorHandler(Object.assign(new Error('bad'), { status: 503 }), request(), res, vi.fn());

    expect(status).toHaveBeenCalledWith(500);
  });

  it('hands over to express once headers are sent', () => {
    const { res, status } = response();
    const next: NextFunction = vi.fn();
    const error = new Error('late');

    Object.assign(res, { headersSent: true });
    errorHandler(error, request(), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(status).not.toHaveBeenCalled();
  });
});
