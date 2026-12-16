/** Provides range sample and shared for band. */

import { curveOptions, type CurveOptions } from './interpolation.js';
import type { DashboardOption } from './model.js';
import { chartFrame } from './frame.js';
import { validateRange } from './geometry.js';

export interface RangeSample { x: number; range: readonly [number, number] | null }

export function rangeBandChart(name: string, samples: readonly RangeSample[],
  options: CurveOptions & { color?: string; opacity?: number } = {}): DashboardOption {
  const rows = samples.map(({ x, range }) => {
    if (!Number.isFinite(x)) throw new RangeError('Band coordinates must be finite.');
    if (!range) return [x, '-', '-', '-'];
    const [low, high] = range;
    validateRange(low, high);
    return [x, low, high, high - low];
  });
  const shared = { name, type: 'line' as const, stack: 'range', stackStrategy: 'all' as const,
    showSymbol: false, ...curveOptions(options), itemStyle: { color: options.color }, data: rows,
    dimensions: ['X', 'Low', 'High', 'Width'], lineStyle: { width: 0 } };
  return { ...chartFrame({ type: 'value', scale: true }, { type: 'value', scale: true }),
    tooltip: { trigger: 'axis', confine: true },
    series: [{ ...shared, id: 'lower', silent: true, tooltip: { show: false }, encode: { x: 0, y: 1, tooltip: [] } },
      { ...shared, id: 'band', encode: { x: 0, y: 3, tooltip: [1, 2] }, areaStyle: { opacity: options.opacity } }] };
}
