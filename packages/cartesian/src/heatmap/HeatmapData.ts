/** Defines x indices, y indices, and values used by heatmap data. */

import { requiredAt } from '@fae-suite/charts-core';
import type { HeatmapCell } from './HeatmapTypes.js';

export interface NormalizedHeatmapData<T = unknown> {
  xIndices: Uint32Array;
  yIndices: Uint32Array;
  values: Float64Array;
  payloads: Array<T | undefined>;
  /** Dense lookup for ordinary matrices; sparse lookup caps empty-grid memory. */
  cellLookup: Int32Array | ReadonlyMap<number, number>;
}

const MAX_DENSE_LOOKUP_CELLS = 1_000_000;

export function lookupHeatmapCellIndex(data: NormalizedHeatmapData, coordinate: number): number {
  return data.cellLookup instanceof Int32Array
    ? (data.cellLookup[coordinate] ?? -1)
    : (data.cellLookup.get(coordinate) ?? -1);
}

/**
 * Copies public cells into compact numeric arrays and one bounded dense lookup.
 * Invalid/out-of-range cells are rejected; duplicate coordinates use the last
 * valid observation, matching a streaming snapshot's last-write semantics.
 */
export function normalizeHeatmapData<T>(
  cells: readonly HeatmapCell<T>[],
  xCount: number,
  yCount: number,
): NormalizedHeatmapData<T> {
  const width = Math.max(0, Math.trunc(xCount));
  const height = Math.max(0, Math.trunc(yCount));
  const coordinateToSource = new Map<number, number>();
  for (let sourceIndex = 0; sourceIndex < cells.length; sourceIndex += 1) {
    const cell = requiredAt(cells, sourceIndex);
    const x = Math.trunc(cell.xIndex);
    const y = Math.trunc(cell.yIndex);
    if (
      !Number.isFinite(cell.value) ||
      x !== cell.xIndex ||
      y !== cell.yIndex ||
      x < 0 ||
      x >= width ||
      y < 0 ||
      y >= height
    )
      continue;
    coordinateToSource.set(y * width + x, sourceIndex);
  }
  const xIndices = new Uint32Array(coordinateToSource.size);
  const yIndices = new Uint32Array(coordinateToSource.size);
  const values = new Float64Array(coordinateToSource.size);
  const payloads = new Array<T | undefined>(coordinateToSource.size);
  const gridSize = width * height;
  const cellLookup: Int32Array | Map<number, number> =
    gridSize <= MAX_DENSE_LOOKUP_CELLS ? new Int32Array(gridSize) : new Map<number, number>();
  if (cellLookup instanceof Int32Array) cellLookup.fill(-1);
  let target = 0;
  for (const [coordinate, sourceIndex] of coordinateToSource) {
    const cell = requiredAt(cells, sourceIndex);
    const x = coordinate % width;
    const y = Math.floor(coordinate / width);
    xIndices[target] = x;
    yIndices[target] = y;
    values[target] = cell.value;
    payloads[target] = cell.data;
    if (cellLookup instanceof Int32Array) cellLookup[coordinate] = target;
    else cellLookup.set(coordinate, target);
    target += 1;
  }
  return { xIndices, yIndices, values, payloads, cellLookup };
}
