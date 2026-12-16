/** Provides layers for scatter using point size and x scale. */

import type { ScatterSeriesOption } from './model.js';
import { chartFrame } from './frame.js';
import type { DashboardOptions } from './mount.js';

export interface ScatterPoint { x: number; y: number; name?: string }
export interface ScatterSeries { name: string; points: readonly ScatterPoint[]; color?: string }
export interface ScatterOptions {
  pointSize?: number;
  xScale?: 'linear' | 'log';
  yScale?: 'linear' | 'log';
}

export function scatterChart(series: readonly ScatterSeries[], options: ScatterOptions = {}): DashboardOptions {
  const { pointSize, xScale, yScale } = options;
  if (pointSize !== undefined && (!Number.isFinite(pointSize) || pointSize <= 0)) throw new RangeError('Point size must be positive.');
  const layers = series.map(({ name, points, color }): ScatterSeriesOption => ({ name, type: 'scatter', symbolSize: pointSize,
    dimensions: ['X', 'Y'], encode: { x: 0, y: 1, tooltip: [0, 1] }, itemStyle: { color }, emphasis: { focus: 'self' },
    data: points.map(({ x, y, name }) => {
      if (!Number.isFinite(x) || !Number.isFinite(y) || (xScale === 'log' && x <= 0) || (yScale === 'log' && y <= 0))
        throw new RangeError('Supply finite coordinates and use positive values on logarithmic axes.');
      return { name, value: [x, y] };
    }),
  }));
  const frame = chartFrame({ type: xScale === 'log' ? 'log' : 'value', scale: true },
    { type: yScale === 'log' ? 'log' : 'value', scale: true });
  return () => ({ ...frame, series: layers });
}
