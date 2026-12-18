import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { chatBody, startHarness, type Harness } from './harness.js';

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

let harness: Harness;

beforeAll(async () => {
  harness = await startHarness();
});

afterAll(async () => {
  await harness.close();
});

async function message(response: Response): Promise<string> {
  return errorSchema.parse(await response.json()).error.message;
}

describe('health', () => {
  it('answers without any credentials', async () => {
    const response = await fetch(`${harness.baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok' });
  });

  it('answers 404 as json for unknown routes', async () => {
    const response = await fetch(`${harness.baseUrl}/nope`);

    expect(response.status).toBe(404);
    expect(await message(response)).toBe('Not found');
  });
});

describe('key management', () => {
  it('rejects requests without the admin token', async () => {
    const response = await fetch(`${harness.baseUrl}/v1/keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.test' }),
    });

    expect(response.status).toBe(401);
    expect(await message(response)).toBe('Invalid admin token');
  });

  it('rejects a wrong admin token', async () => {
    const response = await fetch(`${harness.baseUrl}/v1/keys`, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nobody@example.test' }),
    });

    expect(response.status).toBe(401);
  });

  it('issues a key once and never stores it in plain text', async () => {
    const response = await harness.admin('/v1/keys', {
      method: 'POST',
      body: JSON.stringify({ email: 'Mixed.Case@Example.TEST', rate_limit_per_minute: 25 }),
    });
    const body = z
      .object({
        id: z.number(),
        email: z.string(),
        rate_limit_per_minute: z.number(),
        key: z.string(),
      })
      .parse(await response.json());

    expect(response.status).toBe(201);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body.key).toMatch(/^lgw_/);
    expect(body.email).toBe('mixed.case@example.test');
    expect(body.rate_limit_per_minute).toBe(25);

    const rows = await harness.query<{ key_hash: string }>(
      'SELECT key_hash FROM api_keys WHERE id = ?',
      [body.id],
    );

    expect(rows[0]?.key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.key_hash).not.toContain(body.key);

    await harness.admin(`/v1/keys/${String(body.id)}`, { method: 'DELETE' });
    await harness.query('DELETE FROM api_keys WHERE id = ?', [body.id]);
    await harness.query('DELETE FROM users WHERE email = ?', [body.email]);
  });

  it('defaults the limit to 60 per minute', async () => {
    const key = await harness.createKey();

    expect(key.rate_limit_per_minute).toBe(60);
  });

  it('gives several keys to one email the same user', async () => {
    const first = await harness.createKey();
    const second = await harness.createKey({ email: first.email });
    const rows = await harness.query<{ user_id: number }>(
      'SELECT user_id FROM api_keys WHERE id IN (?, ?)',
      [first.id, second.id],
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]?.user_id).toBe(rows[1]?.user_id);
  });

  it.each([
    ['a bad email', { email: 'not-an-email' }],
    ['a missing email', {}],
    ['a zero limit', { email: 'a@example.test', rate_limit_per_minute: 0 }],
    ['a fractional limit', { email: 'a@example.test', rate_limit_per_minute: 1.5 }],
    ['an oversized limit', { email: 'a@example.test', rate_limit_per_minute: 100_001 }],
  ])('rejects %s with 400', async (_name, body) => {
    const response = await harness.admin('/v1/keys', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    expect(response.status).toBe(400);
  });

  it('rejects malformed json with 400', async () => {
    const response = await harness.admin('/v1/keys', { method: 'POST', body: '{not json' });

    expect(response.status).toBe(400);
    expect(await message(response)).toBe('Invalid request');
  });

  it('revokes a key, and revoking again still succeeds', async () => {
    const key = await harness.createKey();

    expect((await harness.admin(`/v1/keys/${String(key.id)}`, { method: 'DELETE' })).status).toBe(
      204,
    );
    expect((await harness.admin(`/v1/keys/${String(key.id)}`, { method: 'DELETE' })).status).toBe(
      204,
    );
  });

  it('answers 404 when revoking an unknown key', async () => {
    const response = await harness.admin('/v1/keys/999999999', { method: 'DELETE' });

    expect(response.status).toBe(404);
    expect(await message(response)).toBe('API key not found');
  });

  it('answers 400 for a key id that is not a number', async () => {
    expect((await harness.admin('/v1/keys/abc', { method: 'DELETE' })).status).toBe(400);
  });
});

describe('api key authentication', () => {
  it('rejects a request without a key', async () => {
    const response = await fetch(`${harness.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(chatBody()),
    });

    expect(response.status).toBe(401);
    expect(await message(response)).toBe('Missing API key');
  });

  it('rejects an unknown key', async () => {
    const response = await harness.chat('lgw_unknown');

    expect(response.status).toBe(401);
    expect(await message(response)).toBe('Invalid API key');
  });

  it('does not accept the admin token as an api key', async () => {
    expect((await harness.chat(harness.adminToken)).status).toBe(401);
  });

  it('accepts an issued key', async () => {
    const key = await harness.createKey();

    expect((await harness.chat(key.key)).status).toBe(200);
  });

  it('stops accepting a key once it is revoked', async () => {
    const key = await harness.createKey();

    expect((await harness.chat(key.key)).status).toBe(200);

    await harness.admin(`/v1/keys/${String(key.id)}`, { method: 'DELETE' });

    expect((await harness.chat(key.key)).status).toBe(401);
  });

  it('does not accept an api key on the admin routes', async () => {
    const key = await harness.createKey();
    const response = await fetch(`${harness.baseUrl}/v1/usage`, {
      headers: { Authorization: `Bearer ${key.key}` },
    });

    expect(response.status).toBe(401);
  });
});
