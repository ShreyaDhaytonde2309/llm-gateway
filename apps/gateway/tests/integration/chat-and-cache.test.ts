import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { failWith } from './mock-provider.js';
import { chatBody, startHarness, type Harness, type TestKey } from './harness.js';

const completionSchema = z.looseObject({
  id: z.string(),
  choices: z.array(z.looseObject({ message: z.looseObject({ content: z.string() }) })),
  usage: z.looseObject({ total_tokens: z.number() }),
});

let harness: Harness;
let key: TestKey;

beforeAll(async () => {
  harness = await startHarness();
});

afterAll(async () => {
  await harness.close();
});

beforeEach(async () => {
  await harness.reset();
  key = await harness.createKey();
});

async function content(response: Response): Promise<string> {
  return completionSchema.parse(await response.json()).choices[0]?.message.content ?? '';
}

async function stored(count: number): Promise<void> {
  await vi.waitFor(async () => {
    expect(await harness.cachedKeys()).toHaveLength(count);
  });
}

describe('chat completions', () => {
  it('forwards the request to the provider and returns its answer', async () => {
    const response = await harness.chat(key.key, chatBody('Hello', { temperature: 0.3 }));

    expect(response.status).toBe(200);
    expect(response.headers.get('x-provider')).toBe('openai');
    expect(response.headers.get('x-cache')).toBe('MISS');
    expect(await content(response)).toBe('reply from openai');

    const [forwarded] = harness.primary.requests;

    expect(forwarded?.path).toBe('/v1/chat/completions');
    expect(forwarded?.authorization).toBe('Bearer primary-provider-key');
    expect(forwarded?.body).toMatchObject({
      model: 'gpt-4o-mini',
      temperature: 0.3,
      messages: [{ role: 'user', content: 'Hello' }],
    });
  });

  it('never sends the client key to the provider', async () => {
    await harness.chat(key.key);

    expect(harness.primary.requests[0]?.authorization).not.toContain(key.key);
  });

  it.each([
    ['a missing model', { messages: [{ role: 'user', content: 'x' }] }],
    ['an empty model', { model: '', messages: [{ role: 'user', content: 'x' }] }],
    ['missing messages', { model: 'gpt-4o-mini' }],
    ['empty messages', { model: 'gpt-4o-mini', messages: [] }],
    ['an unknown role', { model: 'gpt-4o-mini', messages: [{ role: 'robot', content: 'x' }] }],
    ['non text content', { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 5 }] }],
    ['a body that is not an object', [1, 2]],
  ])('rejects %s with 400 and never calls the provider', async (_name, body) => {
    const response = await harness.chat(key.key, body as never);

    expect(response.status).toBe(400);
    expect(harness.primary.requests).toHaveLength(0);
  });

  it('rejects malformed json with 400', async () => {
    const response = await fetch(`${harness.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key.key}`, 'Content-Type': 'application/json' },
      body: '{broken',
    });

    expect(response.status).toBe(400);
  });

  it('passes unknown request fields on to the provider', async () => {
    await harness.chat(key.key, chatBody('Hi', { top_p: 0.5, user: 'someone' }));

    expect(harness.primary.requests[0]?.body).toMatchObject({ top_p: 0.5, user: 'someone' });
  });

  it('returns 502 when the provider fails and there is no backup', async () => {
    harness.primary.respondWith(failWith(500));

    const response = await harness.chat(key.key);

    expect(response.status).toBe(502);
  });

  it('returns 502 when the provider rejects the request itself', async () => {
    harness.primary.respondWith(failWith(400));

    expect((await harness.chat(key.key)).status).toBe(502);
  });
});

describe('streaming', () => {
  it('streams the answer as server sent events', async () => {
    const response = await harness.chat(key.key, chatBody('Stream please', { stream: true }));
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('x-cache')).toBe('MISS');
    expect(response.headers.get('x-provider')).toBe('openai');
    expect(text).toContain('reply from openai');
    expect(text.trimEnd().endsWith('data: [DONE]')).toBe(true);
  });

  it('asks the provider for usage even when the client did not', async () => {
    await (await harness.chat(key.key, chatBody('Usage', { stream: true }))).text();

    expect(harness.primary.requests[0]?.body.stream_options).toMatchObject({ include_usage: true });
  });

  it('hides the usage chunk unless the client asked for it', async () => {
    const hidden = await (
      await harness.chat(key.key, chatBody('Hidden usage', { stream: true }))
    ).text();
    const shown = await (
      await harness.chat(
        key.key,
        chatBody('Shown usage', { stream: true, stream_options: { include_usage: true } }),
      )
    ).text();

    expect(hidden).not.toContain('total_tokens');
    expect(shown).toContain('total_tokens');
  });

  it('returns 502 before the stream starts when the provider fails', async () => {
    harness.primary.respondWith(failWith(500));

    const response = await harness.chat(key.key, chatBody('Fail', { stream: true }));

    expect(response.status).toBe(502);
  });
});

describe('exact cache', () => {
  it('answers the second identical request from the cache', async () => {
    const first = await harness.chat(key.key);

    await stored(1);

    const second = await harness.chat(key.key);

    expect(first.headers.get('x-cache')).toBe('MISS');
    expect(second.headers.get('x-cache')).toBe('HIT');
    expect(second.headers.get('x-provider')).toBeNull();
    expect(await second.text()).toBe(await first.text());
    expect(harness.primary.requests).toHaveLength(1);
  });

  it('ignores the order of fields in the request', async () => {
    await harness.chat(key.key, {
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: 'Order' }],
    });
    await stored(1);

    const response = await harness.chat(key.key, {
      messages: [{ content: 'Order', role: 'user' }],
      model: 'gpt-4o-mini',
    });

    expect(response.headers.get('x-cache')).toBe('HIT');
  });

  it.each([
    ['text', chatBody('Another question')],
    ['model', chatBody('Cache me', { model: 'gpt-4o' })],
    ['temperature', chatBody('Cache me', { temperature: 0.9 })],
  ])('does not reuse an answer when the %s differs', async (_name, changed) => {
    await harness.chat(key.key, chatBody('Cache me'));
    await stored(1);

    const response = await harness.chat(key.key, changed);

    expect(response.headers.get('x-cache')).toBe('MISS');
  });

  it.each(['no-cache', 'no-store'])('skips the cache for Cache-Control %s', async (directive) => {
    await harness.chat(key.key);
    await stored(1);

    const response = await harness.chat(key.key, chatBody(), { 'Cache-Control': directive });

    expect(response.headers.get('x-cache')).toBe('BYPASS');
    expect(harness.primary.requests).toHaveLength(2);
  });

  it('does not store a bypassed answer', async () => {
    await harness.chat(key.key, chatBody('Bypass only'), { 'Cache-Control': 'no-cache' });
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(await harness.cachedKeys()).toHaveLength(0);
    expect((await harness.chat(key.key, chatBody('Bypass only'))).headers.get('x-cache')).toBe(
      'MISS',
    );
  });

  it('keeps answers apart between users', async () => {
    const other = await harness.createKey();

    await harness.chat(key.key);
    await stored(1);

    const response = await harness.chat(other.key);

    expect(response.headers.get('x-cache')).toBe('MISS');
    expect(harness.primary.requests).toHaveLength(2);
  });

  it('shares answers between the keys of one user', async () => {
    const sibling = await harness.createKey({ email: key.email });

    await harness.chat(key.key);
    await stored(1);

    expect((await harness.chat(sibling.key)).headers.get('x-cache')).toBe('HIT');
  });

  it('does not cache a failed request', async () => {
    harness.primary.respondWith(failWith(500));
    await harness.chat(key.key);
    harness.primary.reset();

    const response = await harness.chat(key.key);

    expect(response.status).toBe(200);
    expect(response.headers.get('x-cache')).toBe('MISS');
  });

  it('replays a cached stream byte for byte without calling the provider', async () => {
    const live = await harness.chat(key.key, chatBody('Stream cache', { stream: true }));
    const liveText = await live.text();

    await stored(1);

    const replay = await harness.chat(key.key, chatBody('Stream cache', { stream: true }));

    expect(replay.headers.get('x-cache')).toBe('HIT');
    expect(replay.headers.get('content-type')).toContain('text/event-stream');
    expect(await replay.text()).toBe(liveText);
    expect(harness.primary.requests).toHaveLength(1);
  });

  it('caches streamed and plain answers separately', async () => {
    await (await harness.chat(key.key, chatBody('Both', { stream: true }))).text();
    await stored(1);

    const response = await harness.chat(key.key, chatBody('Both'));

    expect(response.headers.get('x-cache')).toBe('MISS');
  });

  it('does not store a stream the client cancelled', async () => {
    harness.primary.respondWith((_request, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
    });

    const controller = new AbortController();
    const response = await fetch(`${harness.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chatBody('Cancelled', { stream: true })),
      signal: controller.signal,
    });

    await response.body?.getReader().read();
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(await harness.cachedKeys()).toHaveLength(0);
  });
});
