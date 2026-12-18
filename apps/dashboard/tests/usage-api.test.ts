import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchUsage, UnauthorizedError } from '../src/api/usage';

const summary = {
  from: '2026-12-10T00:00:00.000Z',
  to: '2026-12-17T05:00:00.000Z',
  interval: 'day',
  totals: {
    requests: 10,
    errors: 1,
    prompt_tokens: 1000,
    completion_tokens: 500,
    cost_usd: 0.42,
    avg_latency_ms: 700.5,
    p95_latency_ms: 2000,
    cache_hit_rate: 0.25,
  },
  by_model: [
    {
      model: 'gpt-4o-mini',
      requests: 10,
      prompt_tokens: 1000,
      completion_tokens: 500,
      cost_usd: 0.42,
    },
  ],
  by_provider: [
    { provider: 'openai', requests: 8 },
    { provider: null, requests: 2 },
  ],
  by_cache_status: [
    { cache_status: 'miss', requests: 6, avg_latency_ms: 900 },
    { cache_status: 'semantic_hit', requests: 2, avg_latency_ms: null },
  ],
  by_key: [
    {
      api_key_id: 3,
      email: 'a@example.test',
      requests: 10,
      prompt_tokens: 1000,
      completion_tokens: 500,
      cost_usd: 0.42,
    },
  ],
  timeseries: [
    {
      bucket: '2026-12-10T00:00:00.000Z',
      requests: 10,
      errors: 1,
      cost_usd: 0.42,
      avg_latency_ms: null,
    },
  ],
};

const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function respond(status: number, body: unknown): void {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);

  fetchMock.mockReset();
  fetchMock.mockImplementation(() => Promise.resolve(new Response(payload, { status })));
  vi.stubGlobal('fetch', fetchMock);
}

function lastCall(): { url: string; init: RequestInit } {
  const [url = '', init = {}] = fetchMock.mock.calls[0] ?? [];

  return { url, init };
}

const signal = new AbortController().signal;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchUsage', () => {
  it('sends the token and the range', async () => {
    respond(200, summary);

    await fetchUsage('tok', { from: '2026-12-10T00:00:00.000Z', apiKeyId: undefined }, signal);

    const { url, init } = lastCall();

    expect(url).toBe('/v1/usage?from=2026-12-10T00%3A00%3A00.000Z');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(init.signal).toBe(signal);
  });

  it('adds the key filter only when one is chosen', async () => {
    respond(200, summary);

    await fetchUsage('tok', { from: '2026-12-10T00:00:00.000Z', apiKeyId: 38 }, signal);

    expect(lastCall().url).toContain('api_key_id=38');
  });

  it('returns the parsed summary', async () => {
    respond(200, summary);

    const result = await fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal);

    expect(result.totals.requests).toBe(10);
    expect(result.by_provider[1]?.provider).toBeNull();
    expect(result.timeseries[0]?.avg_latency_ms).toBeNull();
  });

  it('throws UnauthorizedError on 401', async () => {
    respond(401, { error: { message: 'Invalid admin token' } });

    await expect(
      fetchUsage('bad', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('uses the gateway error message for other failures', async () => {
    respond(400, { error: { message: 'from must be before to' } });

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toThrow('from must be before to');
  });

  it('falls back to the status when the error has no body', async () => {
    respond(502, '');

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toThrow('The gateway returned status 502');
  });

  it('rejects a response that does not match the contract', async () => {
    respond(200, { ...summary, totals: { requests: 'ten' } });

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toThrow('unexpected response');
  });

  it('rejects an unknown cache status', async () => {
    respond(200, {
      ...summary,
      by_cache_status: [{ cache_status: 'stale', requests: 1, avg_latency_ms: 1 }],
    });

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toThrow('unexpected response');
  });

  it('rejects a body that is not json', async () => {
    respond(200, '<html></html>');

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toThrow('unexpected response');
  });

  it('lets a network failure through', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    await expect(
      fetchUsage('tok', { from: summary.from, apiKeyId: undefined }, signal),
    ).rejects.toBeInstanceOf(TypeError);
  });
});
