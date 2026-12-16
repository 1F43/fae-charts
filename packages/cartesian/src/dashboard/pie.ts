/** Defines pie fields for doughnut, series, and label layout. */

import { percentage } from '@fae-suite/charts-core';
import { themedLayer } from './layerTheme.js';
import type { DashboardOption, PieSeriesOption } from './model.js';

export interface Slice { name: string; value: number; color?: string }

export function sliceData(slices: readonly Slice[]) {
  return slices.map(({ name, value, color }) => {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Slice values must be finite and nonnegative.');
    return { name, value, itemStyle: { color } };
  });
}

export function pieChart(name: string, slices: readonly Slice[], options: {
  doughnut?: boolean; radius?: PieSeriesOption['radius']; showLabels?: boolean; labelFormat?: string; startAngle?: number; padAngle?: number;
} = {}): DashboardOption {
  return { aria: { enabled: true }, legend: { type: 'scroll', bottom: 0 }, tooltip: { trigger: 'item', confine: true },
    series: [themedLayer<PieSeriesOption>({
      type: 'pie', name, startAngle: options.startAngle ?? 90, stillShowZeroSum: false,
      label: { show: options.showLabels ?? true, formatter: options.labelFormat ?? '{d}%', alignTo: 'none', bleedMargin: 0 },
      labelLayout: { hideOverlap: true }, data: sliceData(slices),
    }, p => ({
      top: p.sliceInset, bottom: p.legendBand + p.sliceInset,
      radius: options.radius ?? [options.doughnut ? percentage(p.doughnutOpening) : 0, percentage(p.pieRadius)],
      padAngle: options.padAngle ?? p.sliceGapAngle,
      labelLine: { length: p.sliceLabelLength, length2: Math.min(p.sliceLabelEndLength, p.labelGap) },
      emphasis: { focus: 'self', scaleSize: p.sliceHoverGrowth },
    }))] };
}
