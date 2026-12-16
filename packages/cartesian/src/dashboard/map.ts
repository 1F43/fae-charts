/** Defines map fields for features, geometry, and name property. */

import { presentationOf, percentage } from '@fae-suite/charts-core';
import type { DashboardOptions } from './mount.js';

export interface DashboardMapGeometry {
  type: 'FeatureCollection';
  features: { type: 'Feature'; properties: Record<string, unknown>;
    geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] } }[];
}

const maps = new Map<string, DashboardMapGeometry>();
export function registerDashboardMap(name: string, geometry: DashboardMapGeometry) {
  maps.set(name, geometry);
  return () => { if (maps.get(name) === geometry) maps.delete(name); };
}
export function dashboardMap(name: string) { return maps.get(name); }
export interface MapRegionValue { name: string; value: number }
export interface MapOptions {
  nameProperty?: string;
  min?: number;
  max?: number;
  roam?: boolean;
  showLabels?: boolean;
  showColorScale?: boolean;
}

export function mapChart(name: string, map: string, regions: readonly MapRegionValue[], options: MapOptions = {}): DashboardOptions {
  const { nameProperty = 'name', roam = true, showLabels = true, showColorScale = true } = options;
  const names = new Set<string>();
  let observedMin = Number.POSITIVE_INFINITY, observedMax = Number.NEGATIVE_INFINITY;
  for (const { name, value } of regions) {
    if (!name || names.has(name) || !Number.isFinite(value)) throw new RangeError('Regions need distinct names and finite values.');
    names.add(name);
    observedMin = Math.min(observedMin, value);
    observedMax = Math.max(observedMax, value);
  }
  const min = options.min ?? (regions.length ? observedMin : 0);
  const max = options.max ?? (regions.length && observedMax > min ? observedMax : min + 1);
  if (!map || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) throw new RangeError('Register a map and supply a valid color range.');
  return theme => {
    const p = presentationOf(theme.metrics);
    return {
      aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
      visualMap: { show: showColorScale, min, max, left: 'center', bottom: percentage(p.mapInset), itemWidth: p.mapScaleHeight, itemHeight: p.mapScaleWidth, orient: 'horizontal', calculable: true,
        textStyle: { color: theme.text, fontSize: theme.fontSize }, borderColor: theme.border,
        handleStyle: { borderColor: theme.text }, outOfRange: { color: [theme.surface] }, inRange: { color: [theme.surface, theme.palette[2] ?? theme.accent, theme.accent] },
      },
      series: [{ type: 'map', name, map, nameProperty, roam, data: regions.map(region => ({ ...region })),
        layoutCenter: ['50%', percentage(0.5 - (showColorScale ? p.mapScaleSpace / 4 : 0))], layoutSize: percentage(showColorScale ? Math.min(p.mapSize, 1 - p.mapScaleSpace - p.mapInset) : p.mapSize),
        label: { show: showLabels, color: theme.text }, itemStyle: { areaColor: theme.surface, borderColor: theme.border, borderWidth: theme.metrics?.axisStrokeWidth },
        emphasis: { label: { color: theme.text }, itemStyle: { areaColor: theme.positive } },
      }],
    };
  };
}
