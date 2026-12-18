import { useMemo, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useElementWidth } from '../hooks/useElementWidth';
import { niceTicks } from '../utils/ticks';

const HEIGHT = 220;
const MARGIN = { top: 12, right: 12, bottom: 28 };
const MIN_LEFT_MARGIN = 40;
const LABEL_CHARACTER_WIDTH = 7;
const LABEL_PADDING = 4;
const MIN_LABEL_SPACING = 72;
const TICK_LABEL_GAP = 8;
const AXIS_LABEL_OFFSET = 18;

export type SeriesColor = 'primary' | 'critical';

export interface Geometry {
  plotLeft: number;
  plotTop: number;
  plotWidth: number;
  plotHeight: number;
  band: number;
  centerX: (index: number) => number;
  scaleY: (value: number) => number;
}

export interface TooltipRow {
  name: string;
  value: string;
  color: SeriesColor;
}

export interface TooltipContent {
  title: string;
  rows: TooltipRow[];
}

interface Props {
  count: number;
  max: number;
  label: string;
  formatTick: (value: number) => string;
  axisLabel: (index: number) => string;
  tooltip: (index: number) => TooltipContent;
  renderMarks: (geometry: Geometry, active: number | undefined) => ReactNode;
}

export function ChartFrame({
  count,
  max,
  label,
  formatTick,
  axisLabel,
  tooltip,
  renderMarks,
}: Props) {
  const [containerRef, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number>();
  const ticks = useMemo(() => niceTicks(max), [max]);
  const top = ticks[ticks.length - 1] ?? 1;
  const widestLabel = Math.max(...ticks.map((tick) => formatTick(tick).length));
  const left = Math.max(
    MIN_LEFT_MARGIN,
    widestLabel * LABEL_CHARACTER_WIDTH + TICK_LABEL_GAP + LABEL_PADDING,
  );
  const plotWidth = Math.max(0, width - left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = count > 0 ? plotWidth / count : 0;
  const baseline = MARGIN.top + plotHeight;
  const geometry: Geometry = {
    plotLeft: left,
    plotTop: MARGIN.top,
    plotWidth,
    plotHeight,
    band,
    centerX: (index) => left + band * (index + 0.5),
    scaleY: (value) => baseline - (value / top) * plotHeight,
  };
  const labelStep = Math.max(1, Math.ceil(MIN_LABEL_SPACING / Math.max(band, 1)));
  const last = count - 1;
  const content = active === undefined ? undefined : tooltip(active);

  function clamp(index: number): number {
    return Math.min(last, Math.max(0, index));
  }

  function handlePointerMove(event: PointerEvent<SVGRectElement>): void {
    const box = event.currentTarget.getBoundingClientRect();

    setActive(clamp(Math.floor(((event.clientX - box.left) / box.width) * count)));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const current = active ?? last + 1;

    if (event.key === 'ArrowLeft') {
      setActive(clamp(current - 1));
    } else if (event.key === 'ArrowRight') {
      setActive(clamp(current + 1));
    } else if (event.key === 'Home') {
      setActive(0);
    } else if (event.key === 'End') {
      setActive(last);
    } else if (event.key === 'Escape') {
      setActive(undefined);
    } else {
      return;
    }

    event.preventDefault();
  }

  return (
    <div
      ref={containerRef}
      className="chart"
      style={{ height: HEIGHT }}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each value.`}
      onKeyDown={handleKeyDown}
      onFocus={() => {
        setActive((previous) => previous ?? last);
      }}
      onBlur={() => {
        setActive(undefined);
      }}
    >
      {width > 0 && count > 0 && (
        <>
          <svg width={width} height={HEIGHT} aria-hidden="true">
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  className={tick === 0 ? 'baseline' : 'grid'}
                  x1={left}
                  x2={left + plotWidth}
                  y1={geometry.scaleY(tick)}
                  y2={geometry.scaleY(tick)}
                />
                <text
                  className="axis-text"
                  x={left - TICK_LABEL_GAP}
                  y={geometry.scaleY(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {formatTick(tick)}
                </text>
              </g>
            ))}
            {Array.from({ length: count }, (_, index) => index)
              .filter((index) => index % labelStep === 0)
              .map((index) => (
                <text
                  key={index}
                  className="axis-text"
                  x={geometry.centerX(index)}
                  y={baseline + AXIS_LABEL_OFFSET}
                  textAnchor="middle"
                >
                  {axisLabel(index)}
                </text>
              ))}
            {renderMarks(geometry, active)}
            <rect
              className="hit-area"
              x={left}
              y={0}
              width={plotWidth}
              height={HEIGHT}
              onPointerMove={handlePointerMove}
              onPointerLeave={() => {
                setActive(undefined);
              }}
            />
          </svg>
          {active !== undefined && content !== undefined && (
            <div
              className={geometry.centerX(active) > width / 2 ? 'tooltip left' : 'tooltip right'}
              style={{ left: geometry.centerX(active), top: MARGIN.top }}
              role="status"
            >
              <div className="tooltip-title">{content.title}</div>
              {content.rows.map((row) => (
                <div key={row.name} className="tooltip-row">
                  <span className={`line-key ${row.color}`} />
                  <strong>{row.value}</strong>
                  <span>{row.name}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
