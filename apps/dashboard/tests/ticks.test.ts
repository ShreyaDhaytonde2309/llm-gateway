import { describe, expect, it } from 'vitest';
import { niceTicks } from '../src/utils/ticks';

describe('niceTicks', () => {
  it('gives a small axis for no data', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(-5)).toEqual([0, 1]);
  });

  it('starts at zero', () => {
    for (const max of [1, 7, 42, 287, 1234, 0.43, 0.0042]) {
      expect(niceTicks(max)[0]).toBe(0);
    }
  });

  it('reaches at least the maximum', () => {
    for (const max of [1, 7, 42, 287, 1234, 99_999, 0.43, 0.0042, 2031]) {
      const ticks = niceTicks(max);

      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
    }
  });

  it('keeps the steps even', () => {
    for (const max of [3, 17, 287, 1234, 0.43, 0.0042]) {
      const ticks = niceTicks(max);
      const step = (ticks[1] ?? 0) - (ticks[0] ?? 0);

      ticks.slice(1).forEach((tick, index) => {
        expect(tick - (ticks[index] ?? 0)).toBeCloseTo(step, 10);
      });
    }
  });

  it('uses round steps', () => {
    expect(niceTicks(287)).toEqual([0, 100, 200, 300]);
    expect(niceTicks(20)).toEqual([0, 5, 10, 15, 20]);
    expect(niceTicks(0.43)).toEqual([0, 0.2, 0.4, 0.6]);
  });

  it('does not add a tick above the maximum when it fits exactly', () => {
    expect(niceTicks(100)).toEqual([0, 50, 100]);
  });

  it('keeps a handful of ticks', () => {
    for (const max of [1, 7, 42, 287, 1234, 99_999, 0.43]) {
      expect(niceTicks(max).length).toBeLessThanOrEqual(7);
      expect(niceTicks(max).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('has no floating point noise', () => {
    expect(niceTicks(0.7)).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
  });
});
