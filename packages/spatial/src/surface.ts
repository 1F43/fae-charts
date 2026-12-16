/** Provides ordered for surface. */

import type { SpatialPoint, SpatialSurfaceSeries } from './SpatialChartTypes.js';

export interface SurfaceGrid {
  x: readonly number[];
  y: readonly number[];
  z: readonly (readonly (number | null)[])[];
}

export type SurfaceSeriesOptions = Pick<SpatialSurfaceSeries, 'wireframe' | 'mesh' | 'showVertices' | 'pointSize' | 'color' | 'lowColor'>;

export function surfaceSeries(id: string, name: string, grid: SurfaceGrid, options: SurfaceSeriesOptions = {}): SpatialSurfaceSeries {
  const { x, y, z } = grid;
  const ordered = (values: readonly number[]) => values.length >= 2 && values.every((value, index) =>
    Number.isFinite(value) && (!index || value > values[index - 1]!));
  if (!ordered(x) || !ordered(y) || z.length !== y.length) throw new RangeError('Use ordered X and Y coordinates and one height row per Y coordinate.');
  const data: SpatialPoint[] = [];
  for (const [row, heights] of z.entries()) {
    if (heights.length !== x.length) throw new RangeError('Each height row must have one value per X coordinate.');
    for (const [column, height] of heights.entries()) {
      if (height !== null && !Number.isFinite(height)) throw new RangeError('Surface heights must be finite or null.');
      data.push({ x: x[column]!, y: y[row]!, z: height ?? NaN });
    }
  }
  return { ...options, id, name, type: 'surface', columns: x.length, data };
}
