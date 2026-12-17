import { formatClock } from '../utils/format';

export interface RangeOption {
  id: string;
  label: string;
  ms: number;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const RANGES: RangeOption[] = [
  { id: '24h', label: 'Last 24 hours', ms: DAY_MS },
  { id: '7d', label: 'Last 7 days', ms: 7 * DAY_MS },
  { id: '30d', label: 'Last 30 days', ms: 30 * DAY_MS },
  { id: '90d', label: 'Last 90 days', ms: 90 * DAY_MS },
];

interface Props {
  rangeId: string;
  onRange: (id: string) => void;
  keyLabel: string | undefined;
  onClearKey: () => void;
  updatedAt: Date | undefined;
  loading: boolean;
  onRefresh: () => void;
  onSignOut: () => void;
}

export function Toolbar({
  rangeId,
  onRange,
  keyLabel,
  onClearKey,
  updatedAt,
  loading,
  onRefresh,
  onSignOut,
}: Props) {
  return (
    <div className="toolbar">
      <div className="segmented" role="radiogroup" aria-label="Time range">
        {RANGES.map((range) => (
          <button
            key={range.id}
            type="button"
            role="radio"
            aria-checked={range.id === rangeId}
            className="segment"
            onClick={() => {
              onRange(range.id);
            }}
          >
            {range.label}
          </button>
        ))}
      </div>
      {keyLabel !== undefined && (
        <span className="chip">
          {keyLabel}
          <button
            type="button"
            className="chip-remove"
            aria-label="Show all keys"
            onClick={onClearKey}
          >
            ×
          </button>
        </span>
      )}
      <div className="toolbar-end">
        <span className="muted" aria-live="polite">
          {loading
            ? 'Updating…'
            : updatedAt === undefined
              ? ''
              : `Updated ${formatClock(updatedAt)} · times in UTC`}
        </span>
        <button type="button" className="button" onClick={onRefresh}>
          Refresh
        </button>
        <button type="button" className="button" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
