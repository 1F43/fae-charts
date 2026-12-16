/** Provides spatial frame for spatial. */

import type { ChartTween } from '@fae-suite/charts-core';
import type { SpatialPointBuffer } from './SpatialPointBuffer.js';
import type { SpatialProjection } from './SpatialProjection.js';

export function spatialFrame(buffer: SpatialPointBuffer, view: SpatialProjection) {
  return {
    vertices: view.points.slice(),
    series: buffer.pointSeries,
    sizes: buffer.pointSeries.map(item => item.size),
    tones: buffer.points.map((_, i) => buffer.positions[3 * i + 1]!),
    marks: buffer.marks.length ? buffer.points.map(point => ({ ...point })) : [],
  };
}

export type SpatialFrame = ReturnType<typeof spatialFrame>;

export function animateSpatialFrame(tween: ChartTween, old: SpatialFrame, next: SpatialFrame) {
  const indices = new Map<string, number[]>();
  old.series.forEach(({ id, index }, i) => {
    let rows = indices.get(id);
    if (!rows) indices.set(id, rows = []);
    rows[index] = i;
  });
  next.series.forEach(({ id, index }, i) => {
    const j = indices.get(id)?.[index];
    tween.number(j == null ? 0 : old.sizes[j], next.sizes[i], n => { next.sizes[i] = n; });
    if (j == null) return;
    for (let k = 0; k < 3; k++) {
      const offset = 3 * i + k;
      tween.number(old.vertices[3 * j + k], next.vertices[offset], n => { next.vertices[offset] = n; });
    }
    tween.number(old.tones[j], next.tones[i], n => { next.tones[i] = n; });
    const from = old.marks[j], to = next.marks[i];
    if (!from || !to) return;
    for (const key of ['x', 'y', 'z'] as const) tween.number(from[key], to[key], n => { to[key] = n; });
    if (from.vector && to.vector) {
      const vector: [number, number, number] = [...to.vector];
      to.vector = vector;
      vector.forEach((value, k) => tween.number(from.vector![k], value, n => { vector[k] = n; }));
    }
  });
}
