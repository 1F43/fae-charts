/** Bins values into equal-width intervals for the histogram preview and renderer. */

import type { DashboardOption } from './model.js';
import { chartFrame } from './frame.js';
import type { HistogramBin } from './histogram.js';

export function uniformHistogram(name: string, bins: readonly HistogramBin[]): DashboardOption | undefined {
  if (bins.length < 2) return;
  const first = bins[0]!;
  const width = first.upper - first.lower;
  if (!Number.isFinite(width)) return;
  for (let i = 0; i < bins.length; i++) {
    const bin = bins[i]!;
    const center = bin.lower + (bin.upper - bin.lower) / 2;
    if (center <= bin.lower || center >= bin.upper || bin.color !== undefined || (i && bin.lower !== bins[i - 1]!.upper) ||
        Math.abs((bin.upper - bin.lower) - width) > 1e-12 * width) return;
  }
  const last = bins[bins.length - 1]!;
  if (!Number.isFinite(last.upper - first.lower)) return;
  return { ...chartFrame({ type: 'value', min: first.lower, max: last.upper }, { type: 'value' }),
    series: [{ name, type: 'bar', large: true, largeThreshold: 1, progressive: 0,
      barWidth: '100%', barGap: '0%', barCategoryGap: '0%',
      dimensions: ['Lower', 'Upper', 'Value', 'Base', 'Center'],
      encode: { x: 4, y: 2, tooltip: [0, 1, 2] },
      data: bins.map(bin => [bin.lower, bin.upper, bin.value, 0, bin.lower + (bin.upper - bin.lower) / 2]) }] };
}
