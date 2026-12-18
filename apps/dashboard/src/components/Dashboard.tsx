import { useState } from 'react';
import type { UsageSummary } from '../api/usage';
import { useUsage } from '../hooks/useUsage';
import {
  cacheStatusLabel,
  formatBucketAxis,
  formatBucketTitle,
  formatCost,
  formatCount,
  formatLatency,
} from '../utils/format';
import { BarChart, type BarPoint } from './BarChart';
import { BreakdownTable, ShareBar } from './BreakdownTable';
import { ChartCard } from './ChartCard';
import { LineChart, type LinePoint } from './LineChart';
import { StatTiles } from './StatTiles';
import { RANGES, Toolbar } from './Toolbar';

interface Props {
  token: string;
  onSignOut: () => void;
  onRejected: () => void;
}

const INTERVAL_NOTE = { hour: 'Per hour, UTC', day: 'Per day, UTC' } as const;

function requestPoints(summary: UsageSummary): BarPoint[] {
  return summary.timeseries.map((point) => ({
    key: point.bucket,
    title: formatBucketTitle(point.bucket, summary.interval),
    axis: formatBucketAxis(point.bucket, summary.interval),
    segments: [
      {
        name: 'Succeeded',
        value: point.requests - point.errors,
        display: formatCount(point.requests - point.errors),
        color: 'primary',
      },
      {
        name: 'Errors',
        value: point.errors,
        display: formatCount(point.errors),
        color: 'critical',
      },
    ],
  }));
}

function costPoints(summary: UsageSummary): BarPoint[] {
  return summary.timeseries.map((point) => ({
    key: point.bucket,
    title: formatBucketTitle(point.bucket, summary.interval),
    axis: formatBucketAxis(point.bucket, summary.interval),
    segments: [
      {
        name: 'Cost',
        value: point.cost_usd,
        display: formatCost(point.cost_usd),
        color: 'primary',
      },
    ],
  }));
}

function latencyPoints(summary: UsageSummary): LinePoint[] {
  return summary.timeseries.map((point) => ({
    key: point.bucket,
    title: formatBucketTitle(point.bucket, summary.interval),
    axis: formatBucketAxis(point.bucket, summary.interval),
    value: point.avg_latency_ms,
    display: point.avg_latency_ms === null ? 'No requests' : formatLatency(point.avg_latency_ms),
  }));
}

export function Dashboard({ token, onSignOut, onRejected }: Props) {
  const [rangeId, setRangeId] = useState('7d');
  const [apiKeyId, setApiKeyId] = useState<number>();
  const [reload, setReload] = useState(0);
  const range = RANGES.find((option) => option.id === rangeId) ?? RANGES[1];
  const usage = useUsage(token, range?.ms ?? 0, apiKeyId, reload, onRejected);
  const summary = usage.data;
  const keyEmail = summary?.by_key.find((entry) => entry.api_key_id === apiKeyId)?.email;
  const totalRequests = summary?.totals.requests ?? 0;

  return (
    <main className="page">
      <header className="page-header">
        <h1>LLM Gateway</h1>
        <p className="muted">Usage, cost and latency</p>
      </header>
      <Toolbar
        rangeId={rangeId}
        onRange={setRangeId}
        keyLabel={
          apiKeyId === undefined
            ? undefined
            : `Key ${String(apiKeyId)}${keyEmail === undefined ? '' : ` · ${keyEmail}`}`
        }
        onClearKey={() => {
          setApiKeyId(undefined);
        }}
        updatedAt={usage.updatedAt}
        loading={usage.loading}
        onRefresh={() => {
          setReload((previous) => previous + 1);
        }}
        onSignOut={onSignOut}
      />
      {usage.error !== undefined && (
        <div className="banner" role="alert">
          <span>{usage.error}</span>
          <button
            type="button"
            className="button small"
            onClick={() => {
              setReload((previous) => previous + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
      {summary === undefined ? (
        usage.error === undefined && <p className="muted status">Loading usage…</p>
      ) : (
        <div className={usage.loading ? 'content stale' : 'content'} aria-busy={usage.loading}>
          <StatTiles summary={summary} />
          {totalRequests === 0 ? (
            <section className="card empty">
              <h2>No requests in this range</h2>
              <p className="muted">Pick a longer range or send a request through the gateway.</p>
            </section>
          ) : (
            <>
              <ChartCard
                title="Requests"
                subtitle={INTERVAL_NOTE[summary.interval]}
                legend={
                  <ul className="legend" aria-label="Legend">
                    <li>
                      <span className="swatch primary" />
                      Succeeded
                    </li>
                    <li>
                      <span className="swatch critical" />
                      Errors
                    </li>
                  </ul>
                }
                table={{
                  head: ['Time', 'Requests', 'Errors'],
                  rows: summary.timeseries.map((point) => [
                    formatBucketTitle(point.bucket, summary.interval),
                    formatCount(point.requests),
                    formatCount(point.errors),
                  ]),
                }}
              >
                <BarChart
                  label="Requests over time"
                  points={requestPoints(summary)}
                  formatTick={formatCount}
                />
              </ChartCard>
              <div className="columns">
                <ChartCard
                  title="Cost"
                  subtitle={INTERVAL_NOTE[summary.interval]}
                  table={{
                    head: ['Time', 'Cost'],
                    rows: summary.timeseries.map((point) => [
                      formatBucketTitle(point.bucket, summary.interval),
                      formatCost(point.cost_usd),
                    ]),
                  }}
                >
                  <BarChart
                    label="Cost over time"
                    points={costPoints(summary)}
                    formatTick={formatCost}
                  />
                </ChartCard>
                <ChartCard
                  title="Average latency"
                  subtitle={INTERVAL_NOTE[summary.interval]}
                  table={{
                    head: ['Time', 'Average latency'],
                    rows: summary.timeseries.map((point) => [
                      formatBucketTitle(point.bucket, summary.interval),
                      formatLatency(point.avg_latency_ms),
                    ]),
                  }}
                >
                  <LineChart
                    label="Average latency over time"
                    seriesName="Average latency"
                    points={latencyPoints(summary)}
                    formatTick={formatLatency}
                  />
                </ChartCard>
              </div>
              <div className="columns">
                <BreakdownTable
                  title="By model"
                  subtitle="Ranked by cost"
                  rows={summary.by_model}
                  rowKey={(row) => row.model}
                  columns={[
                    { header: 'Model', cell: (row) => row.model },
                    { header: 'Requests', numeric: true, cell: (row) => formatCount(row.requests) },
                    {
                      header: 'Tokens',
                      numeric: true,
                      cell: (row) => formatCount(row.prompt_tokens + row.completion_tokens),
                    },
                    { header: 'Cost', numeric: true, cell: (row) => formatCost(row.cost_usd) },
                  ]}
                />
                <BreakdownTable
                  title="By key"
                  subtitle="Ranked by cost. Select a key to filter the page."
                  rows={summary.by_key}
                  rowKey={(row) => String(row.api_key_id)}
                  columns={[
                    {
                      header: 'Key',
                      cell: (row) => (
                        <button
                          type="button"
                          className="link"
                          onClick={() => {
                            setApiKeyId(row.api_key_id);
                          }}
                        >
                          {row.email}
                          <span className="muted"> · {row.api_key_id}</span>
                        </button>
                      ),
                    },
                    { header: 'Requests', numeric: true, cell: (row) => formatCount(row.requests) },
                    {
                      header: 'Tokens',
                      numeric: true,
                      cell: (row) => formatCount(row.prompt_tokens + row.completion_tokens),
                    },
                    { header: 'Cost', numeric: true, cell: (row) => formatCost(row.cost_usd) },
                  ]}
                />
              </div>
              <div className="columns">
                <BreakdownTable
                  title="By provider"
                  subtitle="Which provider answered. Cache hits and failed requests have none."
                  rows={summary.by_provider}
                  rowKey={(row) => row.provider ?? 'none'}
                  columns={[
                    { header: 'Provider', cell: (row) => row.provider ?? 'None' },
                    { header: 'Requests', numeric: true, cell: (row) => formatCount(row.requests) },
                    {
                      header: 'Share',
                      numeric: true,
                      cell: (row) => <ShareBar share={row.requests / totalRequests} />,
                    },
                  ]}
                />
                <BreakdownTable
                  title="By cache status"
                  subtitle="How each request used the caches"
                  rows={summary.by_cache_status}
                  rowKey={(row) => row.cache_status}
                  columns={[
                    { header: 'Status', cell: (row) => cacheStatusLabel(row.cache_status) },
                    { header: 'Requests', numeric: true, cell: (row) => formatCount(row.requests) },
                    {
                      header: 'Average latency',
                      numeric: true,
                      cell: (row) => formatLatency(row.avg_latency_ms),
                    },
                  ]}
                />
              </div>
            </>
          )}
        </div>
      )}
    </main>
  );
}
