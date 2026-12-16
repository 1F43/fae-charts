/** Connects interpolation and model for baseline. */

import { curveOptions, type CurveOptions } from './interpolation.js';
import type { DashboardOption } from './model.js';
import { chartFrame } from './frame.js';

export function baselineChart(name: string, points: readonly (readonly [number, number | null])[],
  baseline: number, colors: { above: string; below: string }, options: CurveOptions = {}): DashboardOption {
  if (!Number.isFinite(baseline)) throw new RangeError('Baseline must be finite.');
  let min = baseline, max = baseline;
  const data = points.map(([x, y]) => {
    if (!Number.isFinite(x) || (y !== null && !Number.isFinite(y))) throw new RangeError('Invalid baseline observation.');
    if (y !== null) { min = Math.min(min, y); max = Math.max(max, y); }
    return [x, y ?? '-'];
  });
  return { ...chartFrame({ type: 'value', scale: true }, { type: 'value',
    min: (extent: { min: number }) => Math.min(baseline, extent.min), max: (extent: { max: number }) => Math.max(baseline, extent.max) }),
    visualMap: { type: 'piecewise', show: false, dimension: 1,
      pieces: [...(min < baseline ? [{ gte: min, lt: baseline, color: colors.below }] : []),
        { gte: baseline, lte: max, color: colors.above }] },
    tooltip: { trigger: 'axis', confine: true },
    series: [{ name, type: 'line', showSymbol: false, ...curveOptions(options), data, areaStyle: { origin: baseline } }] };
}
