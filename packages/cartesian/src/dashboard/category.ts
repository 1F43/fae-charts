/** Defines category fields for ID, values, and color. */

import { curveOptions, type CurveOptions } from './interpolation.js';
import type { BarSeriesOption, DashboardOption, LineSeriesOption } from './model.js';
import { dashboardValue } from './format.js';
import { chartFrame } from './frame.js';

export type CategoryLabel = string | { key: string; label: string };

export interface CategorySeries {
  name: string;
  id?: string;
  values: readonly (number | null)[];
  color?: string;
  stack?: string;
}

export interface CategoryOptions extends CurveOptions {
  kind?: 'bar' | 'area' | 'line';
  horizontal?: boolean;
  batchBars?: boolean;
  stacking?: 'none' | 'total' | 'percent';
}

export function categoryChart(labels: readonly CategoryLabel[], series: readonly CategorySeries[],
  options: CategoryOptions = {}): DashboardOption {
  const names = new Map(labels.map(item => typeof item === 'string' ? [item, item] : [item.key, item.label]));
  if (names.size !== labels.length) throw new RangeError('Use distinct keys for categories with the same display label.');
  const keys = [...names.keys()];
  const category = { type: 'category' as const, data: keys, axisLabel: { formatter: (key: string) => names.get(key) ?? key },
    axisPointer: { label: { formatter: (params: { value: unknown }) => names.get(String(params.value)) ?? String(params.value) } },
    boundaryGap: (options.kind ?? 'bar') === 'bar' };
  const value = { type: 'value' as const, ...(options.stacking === 'percent' && { axisLabel: { formatter: '{value}%' } }) };
  const frame = options.horizontal ? chartFrame(value, category) : chartFrame(category, value);
  const totals = new Map<string, { positive: number[]; negative: number[] }>();
  for (const item of series) {
    if (item.values.length !== labels.length) throw new RangeError('Supply one value or null per category.');
    const stack = item.stack ?? 'total';
    let sum = totals.get(stack);
    if (!sum && options.stacking === 'percent') {
      sum = { positive: Array(labels.length).fill(0), negative: Array(labels.length).fill(0) };
      totals.set(stack, sum);
    }
    item.values.forEach((v, i) => {
      if (v === null) return;
      if (!Number.isFinite(v)) throw new RangeError('Category values must be finite or null.');
      if (sum) {
        const side = v < 0 ? sum.negative : sum.positive;
        side[i] = (side[i] ?? 0) + Math.abs(v);
      }
    });
  }
  const layers = series.map((item): LineSeriesOption | BarSeriesOption => {
    const stack = item.stack ?? 'total';
    const sums = totals.get(stack);
    const data = item.values.map((v, i) => {
      if (v === null) return [keys[i]!, '-', '-'];
      const total = sums && (v < 0 ? sums.negative[i] : sums.positive[i]);
      return [keys[i]!, total ? v / total * 100 : v, v];
    });
    const common = {
      name: item.name, id: item.id, data, dimensions: ['Category', sums ? 'Share (%)' : 'Display', 'Value'],
      encode: { x: options.horizontal ? 1 : 0, y: options.horizontal ? 0 : 1, tooltip: [2] },
      ...(sums && { tooltip: { valueFormatter(value: unknown, index: number, maxDecimalPlaces?: number) {
        const share = data[index]?.[1];
        const label = dashboardValue(value, maxDecimalPlaces);
        return typeof share === 'number' ? label + ' (' + dashboardValue(share, maxDecimalPlaces) + '%)' : label;
      } } }),
      itemStyle: { color: item.color }, stack: options.stacking && options.stacking !== 'none' ? stack : undefined,
    };
    if (!options.kind || options.kind === 'bar') return { ...common, type: 'bar',
      ...(options.batchBars && { large: true, largeThreshold: 1, progressive: 0 }) };
    return { ...common, type: 'line', showSymbol: false, ...curveOptions(options, options.horizontal),
      areaStyle: options.kind === 'area' ? {} : undefined };
  });
  const individualBars = (options.kind ?? 'bar') === 'bar' && !options.batchBars;
  return { ...frame, tooltip: { trigger: individualBars ? 'item' : 'axis', confine: true }, series: layers };
}
