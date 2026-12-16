/** Provides category, outliers, and category index for box. */

import { defaultChartMetrics, presentationOf, type ChartMetrics } from '@fae-suite/charts-core';
import type { CustomSeriesOption, DashboardOption } from './model.js';
import { chartFrame } from './frame.js';
import { rectangle } from './geometry.js';
import { roundedMark } from './marks.js';

export interface BoxSummary { label: string; values: readonly [number, number, number, number, number]; outliers?: readonly number[] }

export function boxPlotChart(name: string, boxes: readonly BoxSummary[], horizontal = false): DashboardOption {
  const category = { type: 'category' as const, data: boxes.map(b => b.label) };
  const value = { type: 'value' as const, scale: true };
  const data = boxes.map(({ label, values }, index) => {
    if (values.length !== 5 || values.some((v, i) => !Number.isFinite(v) || (i > 0 && v < values[i - 1]!))) throw new RangeError('Box summaries must be finite and ordered.');
    return { name: label, value: [index, ...values] };
  });
  const outliers = boxes.flatMap((box, i) => (box.outliers ?? []).map(v => {
    if (!Number.isFinite(v)) throw new RangeError('Outliers must be finite.');
    return horizontal ? [v, i] : [i, v];
  }));
  const boxesLayer: CustomSeriesOption = {
    name, type: 'custom', clip: true, data, itemPayload: { originIndex: 3, markAxis: horizontal ? 'y' : 'x' },
    dimensions: ['Category', 'Minimum', 'First quartile', 'Median', 'Third quartile', 'Maximum'],
    encode: { x: horizontal ? [1, 5] : 0, y: horizontal ? 0 : [1, 5], tooltip: [1, 2, 3, 4, 5] },
    renderItem(params, api) {
      const categoryIndex = api.value(0);
      const points = [1, 2, 3, 4, 5].map((dimension) => api.coord(horizontal
        ? [api.value(dimension), categoryIndex] : [categoryIndex, api.value(dimension)]));
      const [low, q1, median, q3, high] = points;
      const size = api.size!([1, 1]) as number[];
      const metrics = (params.itemPayload?.markMetrics ?? defaultChartMetrics) as ChartMetrics;
      const p = presentationOf(metrics);
      const half = Math.min(p.boxMaxWidth, Math.abs(size[horizontal ? 1 : 0]!) * p.boxWidthRatio) / 2;
      const dx = horizontal ? 0 : half;
      const dy = horizontal ? half : 0;
      const color = api.visual('color') as string;
      const line = (x1: number, y1: number, x2: number, y2: number) => ({
        type: 'line' as const, shape: { x1, y1, x2, y2 }, style: { stroke: color, lineWidth: metrics.markStrokeWidth, lineCap: 'round' as const },
        emphasis: { style: { lineWidth: metrics.markHoverStrokeWidth } },
      });
      const cap = (point: number[], fraction = 1) => line(point[0]! - dx * fraction, point[1]! - dy * fraction,
        point[0]! + dx * fraction, point[1]! + dy * fraction);
      return { type: 'group', children: [
        line(low![0]!, low![1]!, q1![0]!, q1![1]!), line(q3![0]!, q3![1]!, high![0]!, high![1]!),
        cap(low!, p.boxCapRatio), cap(high!, p.boxCapRatio),
        roundedMark(rectangle(q1![0]! - dx, q1![1]! - dy, q3![0]! + dx, q3![1]! + dy), color, params.itemPayload),
        cap(median!),
      ] };
    },
  };
  return { ...(horizontal ? chartFrame(value, category) : chartFrame(category, value)),
    series: [boxesLayer,
      { name, type: 'scatter', data: outliers }] };
}
