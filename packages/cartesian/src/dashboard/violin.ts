/** Provides names, densities, and sorted for violin. */

import { defaultChartMetrics, presentationOf, defaultChartPresentation } from '@fae-suite/charts-core';
import type { CustomSeriesOption } from './model.js';
import { customStyle } from './marks.js';
import { chartFrame } from './frame.js';
import type { DashboardOptions } from './mount.js';

export interface ViolinGroup { name: string; samples: readonly number[] }
export interface ViolinOptions {
  bandwidth?: number;
  resolution?: number;
  horizontal?: boolean;
  trim?: boolean;
  showMedian?: boolean;
  widthRatio?: number;
}

export function violinChart(name: string, groups: readonly ViolinGroup[], options: ViolinOptions = {}): DashboardOptions {
  const { bandwidth, resolution = 48, horizontal = false, trim = true, showMedian = true, widthRatio = defaultChartPresentation.violinWidthRatio } = options;
  if (bandwidth !== undefined && (!Number.isFinite(bandwidth) || bandwidth <= 0)) throw new RangeError('Bandwidth must be positive.');
  if (!Number.isInteger(resolution) || resolution < 8 || resolution > 256 || !(widthRatio > 0 && widthRatio <= 1))
    throw new RangeError('Use 8 to 256 density steps and a width ratio greater than zero and at most one.');
  const names = new Set<string>();
  const densities = groups.map(({ name, samples }) => {
    if (!name || names.has(name) || !samples.length || !samples.every(Number.isFinite))
      throw new RangeError('Use distinct group names and nonempty finite samples.');
    names.add(name);
    const sorted = [...samples].sort((a, b) => a - b);
    const low = sorted[0]!, high = sorted[sorted.length - 1]!;
    const mean = samples.reduce((sum, value) => sum + value / samples.length, 0);
    const deviation = Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2 / samples.length, 0));
    const size = bandwidth ?? (deviation ? 1.06 * deviation * samples.length ** -0.2 : Math.max(1, Math.abs(low) * 0.05));
    const extent = trim && low < high ? 0 : size * 3;
    const min = low - extent, max = high + extent;
    if (!Number.isFinite(size) || !(size > 0) || !Number.isFinite(max - min) || min === max)
      throw new RangeError('The density extent must be a finite nonzero span.');
    let peak = 0;
    const points = Array.from({ length: resolution }, (_, i) => {
      const position = min + (max - min) * i / (resolution - 1);
      const density = samples.reduce((sum, sample) => sum + Math.exp(-0.5 * ((sample - position) / size) ** 2), 0);
      peak = Math.max(peak, density);
      return { position, density };
    });
    const median = (sorted[Math.floor((samples.length - 1) / 2)]! / 2) + (sorted[Math.floor(samples.length / 2)]! / 2);
    return { min, max, median, points, peak: peak || 1 };
  });
  const profiles = densities.map(({ points, peak }) => points.map(point => point.density / peak));
  const category = { type: 'category' as const, data: [...names] };
  const value = { type: 'value' as const, scale: true };
  return theme => {
    const metrics = theme.metrics ?? defaultChartMetrics;
    const p = presentationOf(metrics);
    const paint = (hovered: boolean) => customStyle(theme.accent, theme.background, hovered, metrics, theme.markWeights, theme.resolveColor);
    const normal = paint(false), hover = paint(true);
    const data = densities.map(({ min, max, median }, index) => ({ name: groups[index]!.name, value: [index, min, max, median, groups[index]!.samples.length] }));
    const layer: CustomSeriesOption = {
      type: 'custom', name, itemPayload: { expandWidth: true, profiles }, dimensions: ['Group', 'Density start', 'Density end', 'Median', 'Samples'],
      encode: { x: horizontal ? [1, 2] : 0, y: horizontal ? 0 : [1, 2], tooltip: [3, 4] }, data, clip: true,
      renderItem(params, api) {
        const group = Number(api.value(0));
        const profile = params.itemPayload?.profiles?.[group] ?? profiles[group];
        if (!profile) return;
        const min = Number(api.value(1)), max = Number(api.value(2));
        const size = api.size!([1, 1]) as number[];
        const half = Math.abs(size[horizontal ? 1 : 0]!) * (options.widthRatio ?? p.violinWidthRatio) / 2;
        const coordinate = (value: number) => api.coord(horizontal ? [value, group] : [group, value]);
        const sides = profile.map((value, i) => {
          const position = min + (max - min) * i / (profile.length - 1);
          const [x, y] = coordinate(position) as [number, number];
          const spread = half * value;
          return horizontal ? [[x, y - spread], [x, y + spread]] : [[x - spread, y], [x + spread, y]];
        });
        const outline = sides.map(side => side[0]!).concat(sides.reverse().map(side => side[1]!));
        const [x, y] = coordinate(Number(api.value(3))) as [number, number];
        const medianSize = half * p.violinMedianRatio;
        return { type: 'group', children: [
          { type: 'polygon', shape: { points: outline }, style: normal, emphasis: { style: hover } },
          ...(showMedian ? [{ type: 'line' as const, shape: { x1: x - (horizontal ? 0 : medianSize), x2: x + (horizontal ? 0 : medianSize),
            y1: y - (horizontal ? medianSize : 0), y2: y + (horizontal ? medianSize : 0) },
            style: { stroke: theme.text, lineWidth: metrics.markStrokeWidth, lineCap: 'round' as const } }] : []),
        ] };
      },
    };
    return { ...(horizontal ? chartFrame(value, category) : chartFrame(category, value)), series: layer };
  };
}
