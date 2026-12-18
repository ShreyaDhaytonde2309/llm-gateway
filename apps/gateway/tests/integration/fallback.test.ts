import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { chatBody, startHarness, type Harness, type TestKey } from './harness.js';
import { failWith } from './mock-provider.js';

const COOLDOWN_SECONDS = 1;

const completionSchema = z.looseObject({
  choices: z.array(z.looseObject({ message: z.looseObject({ content: z.string() }) })),
});

let harness: Harness;
let key: TestKey;

function backup() {
  if (harness.backup === undefined) {
    throw new Error('The backup provider is not running');
  }

  return harness.backup;
}

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  harness = await startHarness({ backup: true, cooldownSeconds: COOLDOWN_SECONDS });
});

afterAll(async () => {
  await harness.close();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  await sleep(COOLDOWN_SECONDS * 1000 + 100);
  await harness.reset();
  key = await harness.createKey();
});

async function content(response: Response): Promise<string> {
  return completionSchema.parse(await response.json()).choices[0]?.message.content ?? '';
}

describe('provider fallback', () => {
  it('uses the primary provider while it is healthy', async () => {
    const response = await harness.chat(key.key);

    expect(response.headers.get('x-provider')).toBe('openai');
    expect(backup().requests).toHaveLength(0);
  });

  it.each([500, 503, 429, 401])('falls back when the primary answers %i', async (status) => {
    harness.primary.respondWith(failWith(status));

    const response = await harness.chat(key.key);

    expect(response.status).toBe(200);
    expect(response.headers.get('x-provider')).toBe('backup');
    expect(await content(response)).toBe('reply from backup');
  });

  it('sends the backup its own credentials and the same request', async () => {
    harness.primary.respondWith(failWith(500));

    await harness.chat(key.key, chatBody('Same request', { temperature: 0.4 }));

    const [forwarded] = backup().requests;

    expect(forwarded?.authorization).toBe('Bearer backup-provider-key');
    expect(forwarded?.body).toMatchObject({
      model: 'gpt-4o-mini',
      temperature: 0.4,
      messages: [{ role: 'user', content: 'Same request' }],
    });
  });

  it('falls back when the primary drops the connection', async () => {
    harness.primary.respondWith((_request, res) => {
      res.destroy();
    });

    const response = await harness.chat(key.key);

    expect(response.headers.get('x-provider')).toBe('backup');
  });

  it('falls back when the primary sends an invalid answer', async () => {
    harness.primary.respondWith((_request, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"unexpected":true}');
    });

    const response = await harness.chat(key.key);

    expect(response.headers.get('x-provider')).toBe('backup');
  });

  it('does not fall back when the request itself is refused', async () => {
    harness.primary.respondWith(failWith(400));

    const response = await harness.chat(key.key);

    expect(response.status).toBe(502);
    expect(backup().requests).toHaveLength(0);
  });

  it('returns 502 when every provider fails', async () => {
    harness.primary.respondWith(failWith(500));
    backup().respondWith(failWith(500));

    const response = await harness.chat(key.key);

    expect(response.status).toBe(502);
    expect(primaryAndBackupCalls()).toBe(2);
  });

  it('skips the failed primary during the cooldown', async () => {
    harness.primary.respondWith(failWith(500));

    await harness.chat(key.key, chatBody('First'));

    const second = await harness.chat(key.key, chatBody('Second'));
    const third = await harness.chat(key.key, chatBody('Third'));

    expect(second.headers.get('x-provider')).toBe('backup');
    expect(third.headers.get('x-provider')).toBe('backup');
    expect(harness.primary.requests).toHaveLength(1);
    expect(backup().requests).toHaveLength(3);
  });

  it('tries the primary again after the cooldown', async () => {
    harness.primary.respondWith(failWith(500));
    await harness.chat(key.key, chatBody('First'));
    harness.primary.reset();
    await sleep(COOLDOWN_SECONDS * 1000 + 100);

    const response = await harness.chat(key.key, chatBody('After the cooldown'));

    expect(response.headers.get('x-provider')).toBe('openai');
  });

  it('still tries a provider on cooldown when the others fail', async () => {
    harness.primary.respondWith(failWith(500));
    await harness.chat(key.key, chatBody('First'));
    backup().respondWith(failWith(500));
    harness.primary.reset();

    const response = await harness.chat(key.key, chatBody('Backup is down too'));

    expect(response.status).toBe(200);
    expect(response.headers.get('x-provider')).toBe('openai');
  });

  it('falls back for streams before the first byte', async () => {
    harness.primary.respondWith(failWith(500));

    const response = await harness.chat(key.key, chatBody('Stream', { stream: true }));
    const text = await response.text();

    expect(response.headers.get('x-provider')).toBe('backup');
    expect(text).toContain('reply from backup');
    expect(text.trimEnd().endsWith('data: [DONE]')).toBe(true);
  });

  it('logs the backup as the provider that answered', async () => {
    harness.primary.respondWith(failWith(500));
    await harness.chat(key.key);

    const [entry] = await harness.collectLogs(1);

    expect(entry).toMatchObject({ provider: 'backup', statusCode: 200, cacheStatus: 'miss' });
  });

  it('caches an answer that came from the backup', async () => {
    harness.primary.respondWith(failWith(500));
    await harness.chat(key.key, chatBody('Cache the backup'));
    await vi.waitFor(async () => {
      expect(await harness.cachedKeys()).toHaveLength(1);
    });

    const response = await harness.chat(key.key, chatBody('Cache the backup'));

    expect(response.headers.get('x-cache')).toBe('HIT');
    expect(backup().requests).toHaveLength(1);
  });
});

function primaryAndBackupCalls(): number {
  return harness.primary.requests.length + backup().requests.length;
}
