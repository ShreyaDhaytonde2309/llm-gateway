import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isRetryableStatus, ProviderError } from '../../src/providers/provider-error.js';
import { ProviderRouter } from '../../src/providers/router.js';
import type { ChatStream, Provider } from '../../src/providers/types.js';
import type { ChatCompletion, ChatRequest } from '../../src/types/chat.js';
import { HttpError } from '../../src/utils/http-error.js';

const request: ChatRequest = { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] };
const completion: ChatCompletion = { id: 'c1', model: 'gpt-4o-mini', choices: [] };
const COOLDOWN_MS = 30_000;

function provider(
  name: string,
  chat: () => Promise<ChatCompletion> = () => Promise.resolve(completion),
) {
  const chatStream = vi.fn((): Promise<ChatStream> => Promise.resolve(new ReadableStream()));
  const chatCall = vi.fn(chat);
  const instance: Provider = {
    name,
    chat: chatCall,
    chatStream,
    embed: () => Promise.resolve([]),
  };

  return { instance, chat: chatCall, chatStream };
}

function failing(retryable: boolean) {
  return () => Promise.reject(new ProviderError('boom', retryable));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('isRetryableStatus', () => {
  it.each([500, 502, 503, 429, 401, 403, 408])('retries status %i', (status) => {
    expect(isRetryableStatus(status)).toBe(true);
  });

  it.each([400, 404, 422])('does not retry status %i', (status) => {
    expect(isRetryableStatus(status)).toBe(false);
  });
});

describe('ProviderRouter', () => {
  it('answers from the first provider and names it', async () => {
    const primary = provider('openai');
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);
    const result = await router.chat(request);

    expect(result.provider).toBe('openai');
    expect(backup.chat).not.toHaveBeenCalled();
  });

  it('falls back when the first provider fails with a retryable error', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);
    const result = await router.chat(request);

    expect(result.provider).toBe('backup');
    expect(primary.chat).toHaveBeenCalledOnce();
  });

  it('does not fall back on a request error', async () => {
    const primary = provider('openai', failing(false));
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await expect(router.chat(request)).rejects.toBeInstanceOf(ProviderError);
    expect(backup.chat).not.toHaveBeenCalled();
  });

  it('rethrows errors that are not provider errors', async () => {
    const primary = provider('openai', () => Promise.reject(new TypeError('bug')));
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await expect(router.chat(request)).rejects.toBeInstanceOf(TypeError);
    expect(backup.chat).not.toHaveBeenCalled();
  });

  it('throws the last error when every provider fails', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup', () => Promise.reject(new ProviderError('backup down', true)));
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await expect(router.chat(request)).rejects.toThrow('backup down');
  });

  it('reports 503 when no provider is configured', async () => {
    const router = new ProviderRouter([], COOLDOWN_MS);
    const error: unknown = await router.chat(request).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).status).toBe(503);
  });

  it('skips a failed provider during the cooldown', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await router.chat(request);
    await router.chat(request);
    await router.chat(request);

    expect(primary.chat).toHaveBeenCalledOnce();
    expect(backup.chat).toHaveBeenCalledTimes(3);
  });

  it('tries the failed provider again after the cooldown', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup');
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await router.chat(request);
    vi.advanceTimersByTime(COOLDOWN_MS + 1);
    await router.chat(request);

    expect(primary.chat).toHaveBeenCalledTimes(2);
  });

  it('still tries a provider on cooldown when it is the only one left', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup', failing(true));
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await expect(router.chat(request)).rejects.toBeInstanceOf(ProviderError);

    primary.chat.mockImplementation(() => Promise.resolve(completion));

    const result = await router.chat(request);

    expect(result.provider).toBe('openai');
  });

  it('puts a recovered provider back first', async () => {
    const primary = provider('openai', failing(true));
    const backup = provider('backup', failing(true));
    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);

    await expect(router.chat(request)).rejects.toBeInstanceOf(ProviderError);

    primary.chat.mockImplementation(() => Promise.resolve(completion));
    await router.chat(request);
    backup.chat.mockClear();
    primary.chat.mockClear();
    await router.chat(request);

    expect(primary.chat).toHaveBeenCalledOnce();
    expect(backup.chat).not.toHaveBeenCalled();
  });

  it('routes streams the same way', async () => {
    const primary = provider('openai');
    const backup = provider('backup');

    primary.chatStream.mockImplementation(() => Promise.reject(new ProviderError('down', true)));

    const router = new ProviderRouter([primary.instance, backup.instance], COOLDOWN_MS);
    const result = await router.chatStream(request);

    expect(result.provider).toBe('backup');
  });
});
