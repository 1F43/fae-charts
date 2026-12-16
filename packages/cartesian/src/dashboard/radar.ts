/** Builds radar chart marks by projecting series values onto radial axes. */

import type { DashboardOption } from './model.js';

export interface RadarDimension { name: string; max: number; min?: number }
export interface RadarSeries { name: string; values: readonly number[]; color?: string }
export function radarChart(axes: readonly RadarDimension[], series: readonly RadarSeries[]): DashboardOption & { radar: NonNullable<DashboardOption['radar']> } {
  if (axes.length < 3 || axes.some(a => !Number.isFinite(a.max) || !Number.isFinite(a.min ?? 0) || a.max <= (a.min ?? 0)))
    throw new RangeError('Radar charts require at least three valid axis ranges.');
  return { aria: { enabled: true }, legend: { type: 'scroll', bottom: 0 }, tooltip: { confine: true },
    radar: { indicator: axes.map(a => ({ ...a })), splitNumber: 4 },
    series: [{ type: 'radar', areaStyle: {}, data: series.map(s => {
      if (s.values.length !== axes.length || !s.values.every(Number.isFinite)) throw new RangeError('Supply one finite value per radar axis.');
      return { name: s.name, value: [...s.values], itemStyle: { color: s.color } };
    }) }] };
}
