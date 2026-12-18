import { describe, expect, it } from 'vitest';
import { wantsFreshResponse } from '../../src/utils/cache-control.js';

describe('wantsFreshResponse', () => {
  it('is false without the header', () => {
    expect(wantsFreshResponse(undefined)).toBe(false);
  });

  it.each(['no-cache', 'no-store', 'NO-CACHE', ' no-store '])('is true for %s', (value) => {
    expect(wantsFreshResponse(value)).toBe(true);
  });

  it('finds a directive among several', () => {
    expect(wantsFreshResponse('max-age=0, no-cache')).toBe(true);
  });

  it('ignores other directives', () => {
    expect(wantsFreshResponse('max-age=60')).toBe(false);
    expect(wantsFreshResponse('private')).toBe(false);
    expect(wantsFreshResponse('')).toBe(false);
  });
});
