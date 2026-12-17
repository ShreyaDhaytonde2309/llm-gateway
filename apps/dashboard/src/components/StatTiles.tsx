import type { UsageSummary } from '../api/usage';
import { formatCost, formatCount, formatLatency, formatPercent } from '../utils/format';

interface Tile {
  label: string;
  value: string;
  note: string;
}

function tilesFor({ totals, by_cache_status: byCache }: UsageSummary): Tile[] {
  const hits = byCache
    .filter((entry) => entry.cache_status === 'hit' || entry.cache_status === 'semantic_hit')
    .reduce((sum, entry) => sum + entry.requests, 0);
  const misses = byCache
    .filter((entry) => entry.cache_status === 'miss')
    .reduce((sum, entry) => sum + entry.requests, 0);
  const errorRate = totals.requests === 0 ? null : totals.errors / totals.requests;

  return [
    { label: 'Requests', value: formatCount(totals.requests), note: 'All authenticated calls' },
    {
      label: 'Errors',
      value: formatCount(totals.errors),
      note: `${formatPercent(errorRate)} of requests`,
    },
    {
      label: 'Cost',
      value: formatCost(totals.cost_usd),
      note: `${formatCount(totals.prompt_tokens + totals.completion_tokens)} tokens`,
    },
    {
      label: 'Cache hit rate',
      value: formatPercent(totals.cache_hit_rate),
      note: `${formatCount(hits)} hits, ${formatCount(misses)} misses`,
    },
    {
      label: 'Average latency',
      value: formatLatency(totals.avg_latency_ms),
      note: 'Across all requests',
    },
    {
      label: 'p95 latency',
      value: formatLatency(totals.p95_latency_ms),
      note: '95% of requests are faster',
    },
  ];
}

export function StatTiles({ summary }: { summary: UsageSummary }) {
  return (
    <ul className="tiles" aria-label="Summary">
      {tilesFor(summary).map((tile) => (
        <li key={tile.label} className="tile">
          <span className="tile-label">{tile.label}</span>
          <span className="tile-value">{tile.value}</span>
          <span className="tile-note">{tile.note}</span>
        </li>
      ))}
    </ul>
  );
}
