// Geometry for the monthly evolution chart. Pure, so it is unit-tested.

export const CHART_HEIGHT = 160;
export const COLUMN_WIDTH = 48;
const PADDING_TOP = 10;
const PADDING_BOTTOM = 6;

/** A "nice" upper bound: 1, 2, 2.5 or 5 times a power of ten. */
export function niceCeiling(value) {
  if (!(value > 0)) return 0;
  const power = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * power >= value) return step * power;
  }
  return 10 * power;
}

/**
 * Bars for income and expenses plus a polyline for the result. Negative results
 * extend the domain below zero, so a deficit month is drawn under the baseline.
 */
export function evolutionGeometry(points) {
  const values = points.flatMap((point) => [point.income, point.expenses, point.result]);
  const top = niceCeiling(Math.max(0, ...values));
  const bottom = -niceCeiling(Math.max(0, ...values.map((value) => -value)));
  const span = top - bottom || 1;
  const drawable = CHART_HEIGHT - PADDING_TOP - PADDING_BOTTOM;
  const y = (value) => PADDING_TOP + ((top - value) / span) * drawable;
  const baseline = y(0);
  const barWidth = 14;
  const columns = points.map((point, index) => {
    const center = index * COLUMN_WIDTH + COLUMN_WIDTH / 2;
    const bar = (value, x) => ({ x, y: Math.min(y(value), baseline), height: Math.max(Math.abs(baseline - y(value)), value ? 1.5 : 0), width: barWidth });
    return {
      month: point.month,
      center,
      income: bar(point.income, center - barWidth - 1),
      expenses: bar(point.expenses, center + 1),
      resultY: y(point.result),
    };
  });
  return {
    width: Math.max(points.length, 1) * COLUMN_WIDTH,
    height: CHART_HEIGHT,
    baseline,
    top,
    bottom,
    columns,
    resultPath: columns.map((column) => `${column.center},${column.resultY.toFixed(1)}`).join(" "),
  };
}

export function isEmptyEvolution(points) {
  return points.every((point) => point.income === 0 && point.expenses === 0);
}
