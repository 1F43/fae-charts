/** Builds polar area marks from angular categories and radial values. */

import type { DashboardOption } from './model.js';
import { sliceData, type Slice } from './pie.js';

export function polarAreaChart(name: string, slices: readonly Slice[]): DashboardOption {
  const data = sliceData(slices);
  return { aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
    polar: {}, angleAxis: { type: 'category', data: data.map(s => s.name), startAngle: 90 },
    radiusAxis: { type: 'value', min: 0, axisLabel: { hideOverlap: true } },
    series: [{ name, type: 'bar', coordinateSystem: 'polar', colorBy: 'data', data }] };
}
