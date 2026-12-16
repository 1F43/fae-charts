/** Defines numeric regions fields for min, max, and viewport. */

import { requiredAt } from '../data/arrayAccess.js';
import type { RegionRequest } from './RegionLoader.js';

export interface DomainInterval {
  min: number;
  max: number;
}
/** One interval per axis: 1D ranges, 2D rectangles, or 3D boxes. Half-open coverage. */
export type NumericRegion = readonly DomainInterval[];

/** Stable tiles for numeric/time/category-index domains. Bounds and units are source owned. */
export function numericRegions(
  viewport: NumericRegion,
  options: { tileSize: readonly number[]; bounds?: NumericRegion; prefetch?: number; maxRegions?: number },
): RegionRequest<NumericRegion>[] {
  const maxRegions = options.maxRegions ?? 16;
  const prefetch = options.prefetch ?? 0.5;
  if (
    !viewport.length ||
    options.tileSize.length !== viewport.length ||
    !Number.isInteger(maxRegions) ||
    maxRegions < 1 ||
    !Number.isFinite(prefetch) ||
    prefetch < 0
  )
    throw new Error('Invalid region dimensions or limits.');
  let tiles: { coordinates: number[]; region: DomainInterval[] }[] = [{ coordinates: [], region: [] }];
  viewport.forEach((axis, dimension) => {
    const size = requiredAt(options.tileSize, dimension);
    if (
      !Number.isFinite(size) ||
      size <= 0 ||
      !Number.isFinite(axis.min) ||
      !Number.isFinite(axis.max) ||
      axis.max <= axis.min
    )
      throw new Error('Invalid numeric region.');
    const margin = (axis.max - axis.min) * prefetch;
    const bounds = options.bounds?.[dimension];
    const min = Math.max(axis.min - margin, bounds?.min ?? -Infinity);
    const max = Math.min(axis.max + margin, bounds?.max ?? Infinity);
    if (max <= min) {
      tiles = [];
      return;
    }
    const first = Math.floor(min / size);
    const last = Math.ceil(max / size) - 1;
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || (last - first + 1) * tiles.length > maxRegions)
      throw new Error('Too many tiles; increase tile size or request a coarser resolution.');
    tiles = tiles.flatMap((tile) =>
      Array.from({ length: last - first + 1 }, (_, offset) => {
        const coordinate = first + offset;
        return {
          coordinates: [...tile.coordinates, coordinate],
          region: [
            ...tile.region,
            {
              min: Math.max(coordinate * size, bounds?.min ?? -Infinity),
              max: Math.min((coordinate + 1) * size, bounds?.max ?? Infinity),
            },
          ],
        };
      }),
    );
  });
  // Center/visible tiles win over speculative neighbors when concurrency is limited.
  const distance = (region: NumericRegion) =>
    region.reduce((sum, axis, index) => {
      const view = requiredAt(viewport, index);
      return sum + Math.abs((axis.min + axis.max - view.min - view.max) / requiredAt(options.tileSize, index));
    }, 0);
  return tiles
    .sort((a, b) => distance(a.region) - distance(b.region))
    .map(({ region }) => ({ key: JSON.stringify(region), region }));
}
