import { ChartFrame, type Geometry, type SeriesColor } from './ChartFrame';

const MAX_BAR_WIDTH = 24;
const SURFACE_GAP = 2;
const MIN_SEGMENT_HEIGHT = 2;
const CORNER_RADIUS = 4;

export interface BarSegment {
  name: string;
  value: number;
  display: string;
  color: SeriesColor;
}

export interface BarPoint {
  key: string;
  title: string;
  axis: string;
  segments: BarSegment[];
}

interface Props {
  label: string;
  points: BarPoint[];
  formatTick: (value: number) => string;
}

function barPath(x: number, top: number, bottom: number, width: number, rounded: boolean): string {
  const radius = rounded ? Math.min(CORNER_RADIUS, width / 2, bottom - top) : 0;

  if (radius === 0) {
    return `M${String(x)},${String(bottom)}V${String(top)}H${String(x + width)}V${String(bottom)}Z`;
  }

  return [
    `M${String(x)},${String(bottom)}`,
    `V${String(top + radius)}`,
    `a${String(radius)},${String(radius)} 0 0 1 ${String(radius)},${String(-radius)}`,
    `H${String(x + width - radius)}`,
    `a${String(radius)},${String(radius)} 0 0 1 ${String(radius)},${String(radius)}`,
    `V${String(bottom)}Z`,
  ].join('');
}

function renderBar(point: BarPoint, index: number, geometry: Geometry, isActive: boolean) {
  const width = Math.min(MAX_BAR_WIDTH, Math.max(1, geometry.band - SURFACE_GAP));
  const x = geometry.centerX(index) - width / 2;
  const visible = point.segments.filter((segment) => segment.value > 0);
  let cumulative = 0;

  return visible.map((segment, position) => {
    const lower = cumulative;

    cumulative += segment.value;

    const bottom = geometry.scaleY(lower) - (position === 0 ? 0 : SURFACE_GAP);
    const top = Math.min(geometry.scaleY(cumulative), bottom - MIN_SEGMENT_HEIGHT);
    const isTop = position === visible.length - 1;

    return (
      <path
        key={segment.name}
        className={`bar ${segment.color}${isActive ? ' active' : ''}`}
        d={barPath(x, top, bottom, width, isTop)}
      />
    );
  });
}

export function BarChart({ label, points, formatTick }: Props) {
  const totals = points.map((point) =>
    point.segments.reduce((sum, segment) => sum + segment.value, 0),
  );
  const max = Math.max(0, ...totals);

  return (
    <ChartFrame
      count={points.length}
      max={max}
      label={label}
      formatTick={formatTick}
      axisLabel={(index) => points[index]?.axis ?? ''}
      tooltip={(index) => {
        const point = points[index];

        return {
          title: point?.title ?? '',
          rows: (point?.segments ?? []).map((segment) => ({
            name: segment.name,
            value: segment.display,
            color: segment.color,
          })),
        };
      }}
      renderMarks={(geometry, active) => (
        <g>{points.map((point, index) => renderBar(point, index, geometry, index === active))}</g>
      )}
    />
  );
}
