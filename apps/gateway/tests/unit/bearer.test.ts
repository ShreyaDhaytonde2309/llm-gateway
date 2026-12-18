import { describe, expect, it } from 'vitest';
import { readBearerToken } from '../../src/utils/bearer.js';

describe('readBearerToken', () => {
  it('reads the token', () => {
    expect(readBearerToken('Bearer abc123')).toBe('abc123');
  });

  it('ignores the case of the scheme', () => {
    expect(readBearerToken('bearer abc123')).toBe('abc123');
    expect(readBearerToken('BEARER abc123')).toBe('abc123');
  });

  it('returns nothing without a header', () => {
    expect(readBearerToken(undefined)).toBeUndefined();
  });

  it.each(['Basic abc123', 'Bearer', 'Bearer ', 'abc123', 'Bearer two parts'])(
    'rejects %j',
    (value) => {
      expect(readBearerToken(value)).toBeUndefined();
    },
  );
});
