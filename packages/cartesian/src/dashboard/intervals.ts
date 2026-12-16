/** Provides interval value, interval options, and interval chart for intervals. */

import { defaultChartMetrics, presentationOf, defaultChartPresentation, type ChartMetrics } from '@fae-suite/charts-core';
import type { CustomSeriesOption, DashboardOption } from './model.js';
import { chartFrame } from './frame.js';
import { rectangle, validateRange } from './geometry.js';
import { roundedMark } from './marks.js';

export interface IntervalValue { label: string; low: number; high: number; color?: string; values?: readonly number[] }
export interface IntervalOptions { horizontal?: boolean; widthRatio?: number; capRatio?: number; strokeWidth?: number; valueLabels?: readonly string[] }

export function intervalChart(name: string, data: readonly IntervalValue[], kind: 'floatingBar' | 'errorBar',
  options: IntervalOptions = {}): DashboardOption {
  const horizontal = options.horizontal ?? false;
  const category = { type: 'category' as const, data: data.map(row => row.label) };
  const value = { type: 'value' as const, scale: true };
  const width = options.widthRatio ?? defaultChartPresentation.intervalWidthRatio;
  const cap = options.capRatio ?? defaultChartPresentation.errorCapRatio;
  if (!(width > 0 && width <= 1 && cap >= 0 && cap <= 1)) throw new RangeError('Invalid interval width or cap ratio.');
  if (options.strokeWidth !== undefined && (!Number.isFinite(options.strokeWidth) || options.strokeWidth < 0))
    throw new RangeError('Stroke width must be finite and nonnegative.');
  const labels = options.valueLabels ?? [];
  const tooltip = labels.length ? labels.map((_, i) => 3 + i) : [1, 2];
  const series: CustomSeriesOption = {
    name, type: 'custom', clip: true,
    itemPayload: { markAxis: horizontal ? 'y' : 'x' },
    dimensions: ['Category', 'Low', 'High', ...labels],
    encode: { x: horizontal ? [1, 2] : 0, y: horizontal ? 0 : [1, 2], tooltip, itemName: 0 },
    data: data.map((row, i) => {
      validateRange(row.low, row.high);
      const values = row.values ?? [];
      if (values.length !== labels.length || !values.every(Number.isFinite)) throw new RangeError('Supply one finite observation per value label.');
      return { name: row.label, value: [i, row.low, row.high, ...values], itemStyle: { color: row.color } };
    }),
    renderItem(params, api) {
      const i = api.value(0), low = api.value(1), high = api.value(2);
      const a = api.coord(horizontal ? [low, i] : [i, low]);
      const b = api.coord(horizontal ? [high, i] : [i, high]);
      const size = api.size!([1, 1]) as number[];
      const metrics = params.itemPayload?.markMetrics as ChartMetrics | undefined;
      const p = presentationOf(metrics);
      const half = Math.abs(size[horizontal ? 1 : 0]!) * (options.widthRatio ?? p.intervalWidthRatio) / 2;
      const x = a[0]!, y = a[1]!, endX = b[0]!, endY = b[1]!;
      const dx = horizontal ? 0 : half, dy = horizontal ? half : 0;
      const color = api.visual('color');
      if (kind === 'floatingBar') {
        const bounds = rectangle(x - dx, y - dy, endX + dx, endY + dy);
        return roundedMark(bounds, color as string, params.itemPayload);
      }
      const cap = options.capRatio ?? p.errorCapRatio;
      const strokeWidth = options.strokeWidth ?? (metrics ?? defaultChartMetrics).markStrokeWidth;
      const line = (x1: number, y1: number, x2: number, y2: number) => ({
        type: 'line' as const, shape: { x1, y1, x2, y2 }, style: { stroke: color, lineWidth: strokeWidth, lineCap: 'round' as const },
      });
      return { type: 'group', children: [line(x, y, endX, endY),
        line(x - dx * cap, y - dy * cap, x + dx * cap, y + dy * cap),
        line(endX - dx * cap, endY - dy * cap, endX + dx * cap, endY + dy * cap)] };
    },
  };
  return { ...(horizontal ? chartFrame(value, category) : chartFrame(category, value)), series: [series] };
}
