import { describe, expect, it } from 'vitest';
import { canonicalJson } from '../../src/utils/canonical-json.js';

describe('canonicalJson', () => {
  it('produces the same text whatever the key order', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });

  it('sorts keys at every depth', () => {
    const left = { outer: { z: 1, a: { y: 2, b: 3 } } };
    const right = { outer: { a: { b: 3, y: 2 }, z: 1 } };

    expect(canonicalJson(left)).toBe(canonicalJson(right));
    expect(canonicalJson(left)).toBe('{"outer":{"a":{"b":3,"y":2},"z":1}}');
  });

  it('sorts keys inside arrays but keeps the array order', () => {
    expect(canonicalJson([{ b: 1, a: 2 }, { c: 3 }])).toBe('[{"a":2,"b":1},{"c":3}]');
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
  });

  it('keeps different values apart', () => {
    expect(canonicalJson({ a: 1 })).not.toBe(canonicalJson({ a: 2 }));
    expect(canonicalJson({ a: 1 })).not.toBe(canonicalJson({ b: 1 }));
  });

  it('passes primitives and null through', () => {
    expect(canonicalJson('text')).toBe('"text"');
    expect(canonicalJson(5)).toBe('5');
    expect(canonicalJson(null)).toBe('null');
  });
});
