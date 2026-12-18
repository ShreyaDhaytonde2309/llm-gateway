import type { CacheStatus } from '../api/usage';

export type Interval = 'hour' | 'day';

const COMPACT_FROM = 10_000;
const MIN_COST = 0.000001;
const SMALL_COST = 0.01;
const MILLISECONDS_PER_SECOND = 1000;
const FINE_LATENCY_BELOW = 10;

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const full = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const hourTitle = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const hourAxis = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const dayTitle = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});
const dayAxis = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
});
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function formatCount(value: number): string {
  return value >= COMPACT_FROM ? compact.format(value) : full.format(value);
}

export function formatCost(value: number): string {
  if (value === 0) {
    return '$0.00';
  }

  if (value < MIN_COST) {
    return '<$0.000001';
  }

  return value < SMALL_COST ? `$${String(Number(value.toPrecision(2)))}` : currency.format(value);
}

export function formatPercent(rate: number | null): string {
  return rate === null ? '—' : `${(rate * 100).toFixed(1)}%`;
}

export function formatLatency(value: number | null): string {
  if (value === null) {
    return '—';
  }

  if (value >= MILLISECONDS_PER_SECOND) {
    return `${(value / MILLISECONDS_PER_SECOND).toFixed(2)} s`;
  }

  return `${value.toFixed(value < FINE_LATENCY_BELOW ? 1 : 0)} ms`;
}

export function formatBucketTitle(iso: string, interval: Interval): string {
  const date = new Date(iso);

  return interval === 'hour' ? `${hourTitle.format(date)} UTC` : `${dayTitle.format(date)} UTC`;
}

export function formatBucketAxis(iso: string, interval: Interval): string {
  const date = new Date(iso);

  return interval === 'hour' ? hourAxis.format(date) : dayAxis.format(date);
}

export function formatClock(date: Date): string {
  return `${clock.format(date)} UTC`;
}

export function cacheStatusLabel(status: CacheStatus): string {
  switch (status) {
    case 'hit':
      return 'Exact hit';
    case 'semantic_hit':
      return 'Semantic hit';
    case 'miss':
      return 'Miss';
    case 'bypass':
      return 'Bypassed';
    case 'none':
      return 'Not cacheable';
  }
}
