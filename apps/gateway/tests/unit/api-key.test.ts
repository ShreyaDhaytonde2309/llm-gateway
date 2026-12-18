import { describe, expect, it } from 'vitest';
import { generateApiKey, hashApiKey } from '../../src/utils/api-key.js';

describe('generateApiKey', () => {
  it('starts with the lgw_ prefix', () => {
    expect(generateApiKey().startsWith('lgw_')).toBe(true);
  });

  it('uses only url safe characters', () => {
    expect(generateApiKey()).toMatch(/^lgw_[A-Za-z0-9_-]{43}$/);
  });

  it('never repeats', () => {
    const keys = new Set(Array.from({ length: 200 }, () => generateApiKey()));

    expect(keys.size).toBe(200);
  });
});

describe('hashApiKey', () => {
  it('returns a sha256 hex digest', () => {
    expect(hashApiKey('lgw_example')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is stable for the same key', () => {
    expect(hashApiKey('lgw_example')).toBe(hashApiKey('lgw_example'));
  });

  it('differs between keys', () => {
    expect(hashApiKey('lgw_one')).not.toBe(hashApiKey('lgw_two'));
  });

  it('never contains the key', () => {
    expect(hashApiKey('lgw_example')).not.toContain('example');
  });
});
