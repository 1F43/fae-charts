/** Provides bin samples, values, and lower for histogram. */

import type { CustomSeriesOption, DashboardOption } from './model.js';
import { uniformHistogram } from './uniformHistogram.js';
import { sampleEdges } from './sampleEdges.js';
import { chartFrame } from './frame.js';
import { rectangle, validateRange } from './geometry.js';
import { roundedMark } from './marks.js';

export interface HistogramBin { lower: number; upper: number; value: number; color?: string }

export function binSamples(samples: Iterable<number>, edges?: readonly number[] | number, density = false): HistogramBin[] {
  if (edges === undefined || typeof edges === 'number') {
    const values = Array.from(samples).filter(Number.isFinite);
    return binSamples(values, sampleEdges(values, edges), density);
  }
  if (edges.length < 2) throw new RangeError('Supply at least two bin edges.');
  const bins = edges.slice(1).map((upper, i) => {
    const lower = edges[i]!;
    validateRange(lower, upper);
    if (lower === upper) throw new RangeError('Bin widths must be positive.');
    return { lower, upper, value: 0 };
  });
  let count = 0;
  for (const value of samples) {
    if (!Number.isFinite(value) || value < edges[0]! || value > edges[edges.length - 1]!) continue;
    let low = 0, high = bins.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (value < bins[mid]!.upper) high = mid;
      else low = mid + 1;
    }
    bins[low]!.value++;
    count++;
  }
  if (density && count) for (const bin of bins) bin.value /= count * (bin.upper - bin.lower);
  return bins;
}

export function histogramChart(name: string, bins: readonly HistogramBin[], options: { batchBins?: boolean } = {}): DashboardOption {
  let previous = -Infinity;
  for (const bin of bins) {
    validateRange(bin.lower, bin.upper);
    if (bin.lower < previous || bin.lower === bin.upper || !Number.isFinite(bin.value))
      throw new RangeError('Bins must be ordered, disjoint, positive-width intervals with finite values.');
    previous = bin.upper;
  }
  if (options.batchBins) {
    const batched = uniformHistogram(name, bins);
    if (batched) return batched;
  }
  const series: CustomSeriesOption = {
    name, type: 'custom', clip: true, dimensions: ['Lower', 'Upper', 'Value', 'Base'], itemPayload: { markAxis: 'x', originIndex: 3 },
    encode: { x: [0, 1], y: [2, 3], tooltip: [0, 1, 2] },
    data: bins.map(bin => ({ value: [bin.lower, bin.upper, bin.value, 0], itemStyle: { color: bin.color } })),
    renderItem(params, api) {
      const a = api.coord([api.value(0), 0]);
      const b = api.coord([api.value(1), api.value(2)]);
      const bounds = rectangle(a[0]!, a[1]!, b[0]!, b[1]!);
      return roundedMark(bounds, api.visual('color') as string, params.itemPayload);
    },
  };
  return { ...chartFrame({ type: 'value', scale: true }, { type: 'value' }), series: [series] };
}
