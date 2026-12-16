/** Builds scalar and vector field inputs from values and grid dimensions. */

import type { SpatialColumnSeries, SpatialIsosurfaceSeries, SpatialPoint, SpatialVectorSeries, SpatialVolumeSeries } from './SpatialChartTypes.js';

export interface ScalarGrid {
  x: readonly number[];
  y: readonly number[];
  z: readonly number[];
  /** X varies fastest, then Y, then Z. */
  values: ArrayLike<number>;
}

type Options<T> = Omit<T, 'type' | 'name' | 'id' | 'data'>;
type Sample = SpatialPoint & { intensity: number };

function samples({ x, y, z, values }: ScalarGrid) {
  const invalidGrid = () => new RangeError('Supply increasing X, Y and Z axes with one value per grid point.');
  if (values.length !== x.length * y.length * z.length) throw invalidGrid();
  for (const axis of [x, y, z]) {
    if (axis.length < 2) throw invalidGrid();
    let previous = -Infinity;
    for (const value of axis) {
      if (!Number.isFinite(value) || value <= previous) throw invalidGrid();
      previous = value;
    }
  }
  const data: Sample[] = [];
  let min = Infinity, max = -Infinity;
  for (const depth of z) for (const row of y) for (const column of x) {
    const intensity = values[data.length]!;
    if (!Number.isFinite(intensity)) throw new RangeError('Grid values must be finite.');
    data.push({ x: column, y: row, z: depth, intensity });
    min = Math.min(min, intensity);
    max = Math.max(max, intensity);
  }
  return { data, min, max };
}

export function volumeSeries(id: string, name: string, grid: ScalarGrid,
  options: Omit<Options<SpatialVolumeSeries>, 'dimensions' | 'range'> = {}): SpatialVolumeSeries {
  const { data, min, max } = samples(grid);
  return { ...options, type: 'volume', id, name, data, range: [min, max],
    dimensions: [grid.x.length, grid.y.length, grid.z.length] };
}

// The same body diagonal in every cube makes adjacent tetrahedra share their face cuts.
const tetrahedra = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];

export function isosurfaceSeries(id: string, name: string, grid: ScalarGrid, level: number,
  options: Omit<Options<SpatialIsosurfaceSeries>, 'triangles' | 'level'> = {}): SpatialIsosurfaceSeries {
  if (!Number.isFinite(level)) throw new RangeError('Expected a finite isosurface level.');
  const { data: field } = samples(grid);
  const nx = grid.x.length, ny = grid.y.length, plane = nx * ny;
  const data: Sample[] = [], indices: number[] = [];
  const vertices = new Map<number, number>();
  function cut(i: number, j: number) {
    const a = field[i]!, b = field[j]!;
    const key = a.intensity === level ? -i - 1 : b.intensity === level ? -j - 1 :
      Math.min(i, j) * field.length + Math.max(i, j);
    const found = vertices.get(key);
    if (found !== undefined) return found;
    const t = (level - a.intensity) / (b.intensity - a.intensity);
    const index = data.length;
    data.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, intensity: level });
    vertices.set(key, index);
    return index;
  }
  const triangle = (a: number, b: number, c: number) => {
    if (a !== b && b !== c && a !== c) indices.push(a, b, c);
  };
  const offsets = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const inside: number[] = [], outside: number[] = [];
  for (let z = 0; z < grid.z.length - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const base = x + y * nx + z * plane;
    for (const tetrahedron of tetrahedra) {
      inside.length = outside.length = 0;
      for (const corner of tetrahedron) {
        const i = base + offsets[corner]!;
        (field[i]!.intensity >= level ? inside : outside).push(i);
      }
      if (!inside.length || !outside.length) continue;
      const [a, b] = inside.length <= 2 ? [inside, outside] : [outside, inside];
      const v0 = cut(a[0]!, b[0]!), v1 = cut(a[0]!, b[1]!);
      if (a.length === 1) triangle(v0, v1, cut(a[0]!, b[2]!));
      else {
        const v2 = cut(a[1]!, b[0]!), v3 = cut(a[1]!, b[1]!);
        triangle(v0, v1, v2);
        triangle(v2, v1, v3);
      }
    }
  }
  return { ...options, id, name, type: 'isosurface', level, data, triangles: Uint32Array.from(indices) };
}

export function columnSeries(id: string, name: string, data: readonly SpatialPoint[],
  options: Options<SpatialColumnSeries> = {}): SpatialColumnSeries {
  return { ...options, id, name, type: 'column', data };
}

export function vectorFieldSeries(id: string, name: string,
  data: readonly (SpatialPoint & { vector: readonly [number, number, number] })[],
  options: Options<SpatialVectorSeries> = {}): SpatialVectorSeries {
  return { ...options, id, name, type: 'vector', data };
}
