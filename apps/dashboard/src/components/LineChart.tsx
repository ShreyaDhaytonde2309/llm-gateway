import { ChartFrame, type Geometry } from './ChartFrame';

const MARKER_RADIUS = 4;

export interface LinePoint {
  key: string;
  title: string;
  axis: string;
  value: number | null;
  display: string;
}

interface Props {
  label: string;
  seriesName: string;
  points: LinePoint[];
  formatTick: (value: number) => string;
}

interface Run {
  indexes: number[];
}

function runsOf(points: LinePoint[]): Run[] {
  const runs: Run[] = [];
  let current: Run | undefined;

  points.forEach((point, index) => {
    if (point.value === null) {
      current = undefined;
      return;
    }

    if (current === undefined) {
      current = { indexes: [] };
      runs.push(current);
    }

    current.indexes.push(index);
  });

  return runs;
}

function renderRun(run: Run, points: LinePoint[], geometry: Geometry, base: number) {
  const coordinates = run.indexes.map((index) => {
    const value = points[index]?.value ?? 0;

    return `${String(geometry.centerX(index))},${String(geometry.scaleY(value))}`;
  });
  const first = run.indexes[0] ?? 0;
  const last = run.indexes[run.indexes.length - 1] ?? 0;
  const line = `M${coordinates.join('L')}`;
  const area = `${line}L${String(geometry.centerX(last))},${String(base)}L${String(geometry.centerX(first))},${String(base)}Z`;

  if (run.indexes.length === 1) {
    return <g key={first}>{renderDot(first, points, geometry)}</g>;
  }

  return (
    <g key={first}>
      <path className="area primary" d={area} />
      <path className="line primary" d={line} />
    </g>
  );
}

function renderDot(index: number, points: LinePoint[], geometry: Geometry) {
  const value = points[index]?.value;

  if (value === null || value === undefined) {
    return null;
  }

  return (
    <circle
      className="dot primary"
      cx={geometry.centerX(index)}
      cy={geometry.scaleY(value)}
      r={MARKER_RADIUS}
    />
  );
}

export function LineChart({ label, seriesName, points, formatTick }: Props) {
  const max = Math.max(0, ...points.map((point) => point.value ?? 0));
  const lastIndex = points.reduce(
    (found, point, index) => (point.value === null ? found : index),
    -1,
  );

  return (
    <ChartFrame
      count={points.length}
      max={max}
      label={label}
      formatTick={formatTick}
      axisLabel={(index) => points[index]?.axis ?? ''}
      tooltip={(index) => ({
        title: points[index]?.title ?? '',
        rows: [{ name: seriesName, value: points[index]?.display ?? '', color: 'primary' }],
      })}
      renderMarks={(geometry, active) => (
        <g>
          {runsOf(points).map((run) => renderRun(run, points, geometry, geometry.scaleY(0)))}
          {active !== undefined && (
            <line
              className="crosshair"
              x1={geometry.centerX(active)}
              x2={geometry.centerX(active)}
              y1={geometry.plotTop}
              y2={geometry.plotTop + geometry.plotHeight}
            />
          )}
          {lastIndex >= 0 && renderDot(lastIndex, points, geometry)}
          {active !== undefined && active !== lastIndex && renderDot(active, points, geometry)}
        </g>
      )}
    />
  );
}
