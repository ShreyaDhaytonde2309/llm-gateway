import { describe, expect, it } from 'vitest';
import {
  cacheStatusLabel,
  formatBucketAxis,
  formatBucketTitle,
  formatClock,
  formatCost,
  formatCount,
  formatLatency,
  formatPercent,
} from '../src/utils/format';

describe('formatCount', () => {
  it('shows the full number below ten thousand', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(1647)).toBe('1,647');
    expect(formatCount(9999)).toBe('9,999');
  });

  it('shortens from ten thousand', () => {
    expect(formatCount(10_000)).toBe('10K');
    expect(formatCount(459_300)).toBe('459.3K');
    expect(formatCount(1_600_000)).toBe('1.6M');
  });
});

describe('formatCost', () => {
  it('shows zero as dollars and cents', () => {
    expect(formatCost(0)).toBe('$0.00');
  });

  it('shows cents from one cent', () => {
    expect(formatCost(0.01)).toBe('$0.01');
    expect(formatCost(2.714)).toBe('$2.71');
    expect(formatCost(1234.5)).toBe('$1,234.50');
  });

  it('keeps two significant digits below one cent', () => {
    expect(formatCost(0.0042)).toBe('$0.0042');
    expect(formatCost(0.000123)).toBe('$0.00012');
  });

  it('drops trailing zeros below one cent', () => {
    expect(formatCost(0.00009)).toBe('$0.00009');
    expect(formatCost(0.009)).toBe('$0.009');
    expect(formatCost(0.0000099)).toBe('$0.0000099');
    expect(formatCost(0.000001)).toBe('$0.000001');
  });

  it('rounds up to one cent at the edge', () => {
    expect(formatCost(0.0099999)).toBe('$0.01');
  });

  it('does not round a tiny cost down to zero', () => {
    expect(formatCost(0.0000001)).toBe('<$0.000001');
  });
});

describe('formatPercent', () => {
  it('shows one decimal', () => {
    expect(formatPercent(0.289)).toBe('28.9%');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(1)).toBe('100.0%');
  });

  it('shows a dash when there is no rate', () => {
    expect(formatPercent(null)).toBe('—');
  });
});

describe('formatLatency', () => {
  it('shows a dash when there is no latency', () => {
    expect(formatLatency(null)).toBe('—');
  });

  it('shows one decimal below ten milliseconds', () => {
    expect(formatLatency(4.94)).toBe('4.9 ms');
  });

  it('shows whole milliseconds from ten up to a second', () => {
    expect(formatLatency(10)).toBe('10 ms');
    expect(formatLatency(739.4)).toBe('739 ms');
  });

  it('switches to seconds from one second', () => {
    expect(formatLatency(1000)).toBe('1.00 s');
    expect(formatLatency(2031)).toBe('2.03 s');
  });
});

describe('time labels', () => {
  const iso = '2026-12-17T05:00:00.000Z';

  it('labels hours in UTC', () => {
    expect(formatBucketAxis(iso, 'hour')).toBe('05:00');
    expect(formatBucketTitle(iso, 'hour')).toBe('Dec 17, 05:00 UTC');
  });

  it('labels days in UTC', () => {
    expect(formatBucketAxis(iso, 'day')).toBe('Dec 17');
    expect(formatBucketTitle(iso, 'day')).toBe('Thu, Dec 17 UTC');
  });

  it('does not move a day label across the date line', () => {
    expect(formatBucketAxis('2026-12-17T00:00:00.000Z', 'day')).toBe('Dec 17');
    expect(formatBucketAxis('2026-12-17T23:00:00.000Z', 'day')).toBe('Dec 17');
  });

  it('shows the update time in UTC', () => {
    expect(formatClock(new Date('2026-12-17T05:27:09Z'))).toBe('05:27:09 UTC');
  });
});

describe('cacheStatusLabel', () => {
  it('has a label for every status', () => {
    expect(cacheStatusLabel('hit')).toBe('Exact hit');
    expect(cacheStatusLabel('semantic_hit')).toBe('Semantic hit');
    expect(cacheStatusLabel('miss')).toBe('Miss');
    expect(cacheStatusLabel('bypass')).toBe('Bypassed');
    expect(cacheStatusLabel('none')).toBe('Not cacheable');
  });
});
