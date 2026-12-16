/** Defines waterfall fields for start and values. */

import type { DashboardOption } from './model.js';
import { dashboardColors } from './style.js';
import { intervalChart, type IntervalValue } from './intervals.js';

export type WaterfallItem = { label: string; change: number; color?: string } | { label: string; total: true; color?: string };
export function waterfallChart(name: string, items: readonly WaterfallItem[], options: {
  start?: number; horizontal?: boolean; positiveColor?: string; negativeColor?: string; totalColor?: string;
} = {}): DashboardOption {
  let running = options.start ?? 0;
  if (!Number.isFinite(running)) throw new RangeError('Waterfall start must be finite.');
  const rows: IntervalValue[] = items.map(item => {
    const total = 'total' in item;
    const previous = total ? 0 : running;
    if (!total) running += item.change;
    if (!Number.isFinite(running)) throw new RangeError('Waterfall changes must produce a finite total.');
    const color = total ? options.totalColor ?? dashboardColors.accent :
      running >= previous ? options.positiveColor ?? dashboardColors.positive : options.negativeColor ?? dashboardColors.negative;
    return { label: item.label, low: Math.min(previous, running), high: Math.max(previous, running), color: item.color ?? color,
      values: [total ? 0 : item.change, running] };
  });
  const chart = intervalChart(name, rows, 'floatingBar', { horizontal: options.horizontal, valueLabels: ['Change', 'Running total'] });
  const layer = Array.isArray(chart.series) ? chart.series[0] : chart.series;
  if (layer?.itemPayload) layer.itemPayload.changeIndex = 3;
  return chart;
}
