const TARGET_TICKS = 4;
const PRECISION = 1e12;
const STEPS = [1, 2, 5, 10];

export function niceTicks(max: number): number[] {
  if (max <= 0) {
    return [0, 1];
  }

  const rough = max / TARGET_TICKS;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const factor = STEPS.find((candidate) => residual <= candidate) ?? 10;
  const step = factor * magnitude;
  const intervals = Math.ceil(max / step - 1e-9);

  return Array.from({ length: intervals + 1 }, (_, index) => {
    return Math.round(index * step * PRECISION) / PRECISION;
  });
}
