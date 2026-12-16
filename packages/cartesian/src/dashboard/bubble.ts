/** Provides maximum, limit, and radius for bubble. */

import { defaultChartPresentation, type ChartPresentation } from '@fae-suite/charts-core';
import type { DashboardOption, ScatterSeriesOption } from './model.js';
import { themedLayer } from './layerTheme.js';
import { circleSeries } from './circleSeries.js';
import { chartFrame } from './frame.js';

export interface BubblePoint { x: number; y: number; size: number; name?: string }
export interface BubbleOptions { maxRadius?: number; maxSize?: number; color?: string; batchEqualSizes?: boolean; renderer?: 'symbols' | 'circles' }

export function bubbleChart(name: string, points: readonly BubblePoint[], options: BubbleOptions = {}): DashboardOption {
  let maximum = 0;
  const data = points.map(({ x, y, size, name }) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(size) || size < 0)
      throw new RangeError('Bubble values must be finite and size nonnegative.');
    maximum = Math.max(maximum, size);
    return { name, value: [x, y, size] };
  });
  const limit = options.maxSize ?? (maximum || 1);
  const radius = options.maxRadius ?? defaultChartPresentation.bubbleMaxRadius;
  if (!Number.isFinite(limit) || !Number.isFinite(radius) || limit <= 0 || radius <= 0) throw new RangeError('Invalid bubble scale.');
  const diameter = (size: number, p: ChartPresentation = defaultChartPresentation) =>
    2 * (options.maxRadius ?? p.bubbleMaxRadius) * Math.sqrt(Math.min(1, size / limit));
  const base: ScatterSeriesOption = { name, type: 'scatter', dimensions: ['X', 'Y', 'Size'],
    encode: { x: 0, y: 1, tooltip: [0, 1, 2] }, itemStyle: { color: options.color }, emphasis: { focus: 'self' } };
  const frame = chartFrame({ type: 'value', scale: true }, { type: 'value', scale: true });
  if (options.batchEqualSizes && data.length) {
    const groups = new Map<number, typeof data>();
    for (const row of data) {
      const size = diameter(row.value[2]!);
      if (!groups.has(size)) groups.set(size, []);
      if (groups.size > 32) break;
      groups.get(size)!.push(row);
    }
    if (groups.size <= 32) return { ...frame, series: Array.from(groups, ([size, rows]) =>
      themedLayer<ScatterSeriesOption>({
        ...base, id: name + ':' + size, symbol: 'circle',
        large: size > 0, largeThreshold: 1, progressive: 0, data: rows,
      }, p => {
        const width = diameter(rows[0]!.value[2]!, p);
        return { symbolSize: width > 0 && width < 4 ? [4, width] : width };
      })) };
  }
  if (options.renderer === 'circles') return { ...frame, series: [circleSeries(name, data, diameter, options.color)] };
  return { ...frame, series: [themedLayer<ScatterSeriesOption>({
    ...base, data, ...(data.length >= 3000 && { progressive: 2000 }),
  }, p => ({ symbolSize: value => diameter(value[2]!, p) }))] };
}
