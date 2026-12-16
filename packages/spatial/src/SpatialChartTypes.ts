/** Defines spatial chart types fields for magnitude, intensity, and vector. */

import type { ChartTooltipOptions, LocaleOptions, RenderSchedulingOptions, ChartMetrics, ChartNumberFormatOptions } from '@fae-suite/charts-core';

export interface SpatialPoint {
  x: number;
  y: number;
  z: number;
  magnitude?: number;
  intensity?: number;
  vector?: readonly [number, number, number];
  /** Opaque application payload returned to tooltip formatters. */
  data?: unknown;
}

export interface SpatialAxisOptions {
  title?: string;
  min?: number;
  max?: number;
  targetTickCount?: number;
  format?: (value: number) => string;
}

export interface SpatialChartStyle {
  backgroundColor: string;
  gridColor: string;
  axisColor: string;
  textColor: string;
  textMutedColor: string;
  pointColors: readonly string[];
  hoverColor: string;
  markRadius?: number;
  fontSize: number;
  fontFamily?: string;
  metrics?: ChartMetrics;
}

export interface SpatialScatterSeries {
  id: string;
  name: string;
  type: 'scatter';
  data: readonly SpatialPoint[];
  pointSize?: number;
  color?: string;
  visible?: boolean;
}

export interface SpatialLineSeries extends Omit<SpatialScatterSeries, 'type'> {
  type: 'line';
  interpolation?: 'smooth' | 'linear';
  lineWidth?: number;
  showVertices?: boolean;
}

export interface SpatialBubbleSeries extends Omit<SpatialScatterSeries, 'type' | 'data'> {
  type: 'bubble';
  data: readonly (SpatialPoint & { magnitude: number })[];
}

export interface SpatialWaterfallSeries extends Omit<SpatialScatterSeries, 'type'> {
  type: 'waterfall';
  columns: number;
  lowColor?: string;
  showVertices?: boolean;
  wireframe?: boolean;
  interpolation?: 'linear' | 'smooth';
  lineWidth?: number;
}

export interface SpatialSurfaceSeries extends Omit<SpatialScatterSeries, 'type'> {
  type: 'surface';
  /** Row-major grid width. Use surfaceSeries() to create a grid with optional holes. */
  columns: number;
  wireframe?: boolean;
  mesh?: boolean;
  lowColor?: string;
  showVertices?: boolean;
}

type SpatialMarkSeries = Omit<SpatialScatterSeries, 'type'>;

export interface SpatialColumnSeries extends SpatialMarkSeries {
  type: 'column';
  baseline?: number;
  mesh?: boolean;
  widthRatio?: number;
}

export interface SpatialVectorSeries extends SpatialMarkSeries {
  type: 'vector';
  scale?: number;
  arrowSize?: number;
  lineWidth?: number;
}

export interface SpatialVolumeSeries extends SpatialMarkSeries {
  type: 'volume';
  opacity?: number;
  threshold?: number;
  radiusScale?: number;
  renderer?: 'auto' | 'gpu' | 'voxels';
  raySteps?: number;
  lowColor?: string;
  dimensions: readonly [number, number, number];
  range: readonly [number, number];
}

export interface SpatialMeshSeries extends SpatialMarkSeries {
  type: 'mesh';
  triangles: Uint32Array;
  wireframe?: boolean;
  mesh?: boolean;
  lowColor?: string;
  showVertices?: boolean;
}

export interface SpatialIsosurfaceSeries extends Omit<SpatialMeshSeries, 'type'> {
  type: 'isosurface';
  level: number;
}

export type SpatialSeries = SpatialMeshSeries | SpatialScatterSeries | SpatialWaterfallSeries | SpatialSurfaceSeries | SpatialLineSeries | SpatialBubbleSeries
  | SpatialColumnSeries | SpatialVectorSeries | SpatialVolumeSeries | SpatialIsosurfaceSeries;

export interface SpatialChartOptions extends LocaleOptions, ChartNumberFormatOptions {
  xAxis?: SpatialAxisOptions;
  yAxis?: SpatialAxisOptions;
  zAxis?: SpatialAxisOptions;
  series: readonly SpatialSeries[];
  legend?: boolean;
  showGrid?: boolean;
  showAxes?: boolean;
  style: SpatialChartStyle;
  /** Point-plane backend. Automatic/WebGL2 suit large datasets; Canvas2D is
   * deterministic for bounded embedded charts and uses the same projection. */
  pointBackend?: 'auto' | 'webgl2' | 'canvas2d';
  tooltip?: false | ChartTooltipOptions;
  rendering?: Partial<RenderSchedulingOptions>;
  camera?: Partial<{
    azimuth: number;
    elevation: number;
    distance: number;
  }>;
}

export interface SpatialTooltipDatum {
  seriesId: string;
  seriesName: string;
  pointIndex: number;
  point: SpatialPoint;
}
