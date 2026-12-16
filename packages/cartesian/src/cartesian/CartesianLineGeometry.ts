/** Converts series points into visible line segments for Cartesian rendering. */

import { defaultLineInterpolation, interpolateLine, NumericScale, requiredAt, resolveStrokePattern } from '@fae-suite/charts-core';
import { type CartesianLayout } from './CartesianAxes.js';
import { findNumericRange, isValueValidForScale, type PreparedCartesianSeries } from './CartesianData.js';
import { visitLineSamples } from './visitLineSamples.js';

type Point = { x: number; y: number };

function continuesStraight(a: Point, b: Point, x: number, y: number): boolean {
  if (b.x < Math.min(a.x, x) || b.x > Math.max(a.x, x) ||
      b.y < Math.min(a.y, y) || b.y > Math.max(a.y, y)) return false;
  const dx = x - a.x;
  const dy = y - a.y;
  const cross = (b.x - a.x) * dy - (b.y - a.y) * dx;
  return Number.isFinite(cross) && Math.abs(cross) <= 1e-10 * Math.max(Math.abs(dx), Math.abs(dy));
}

export class CartesianLineGeometry {
  private readonly geometryCache = new Map<string, Array<Array<{ x: number; y: number }>>>();
  private dashLengths = new Map<string, { key: string; lengths: Float64Array }>();
  private dashOffsets = new WeakMap<object, number>();
  clear(): void {
    this.geometryCache.clear();
  }

  forget(id: string) {
    this.dashLengths.delete(id);
    const prefix = `${JSON.stringify(id)}:`;
    for (const key of this.geometryCache.keys()) if (key.startsWith(prefix)) this.geometryCache.delete(key);
  }

  dashOffset(segment: object) {
    return this.dashOffsets.get(segment) ?? 0;
  }

  getSegments(
    layout: CartesianLayout,
    item: PreparedCartesianSeries,
    revision: string,
    seriesRevision: number,
    lineWidth: number,
  ): Array<Array<{ x: number; y: number }>> {
    const domainX = layout.xScale.getDomain();
    const yScale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (!yScale) return [];
    const domainY = yScale.getDomain();
    const cacheKey = `${JSON.stringify(item.id)}:${revision}:${lineWidth}:${layout.width}:${layout.height}:${domainX.min}:${domainX.max}:${domainY.min}:${domainY.max}:${item.yAxis ?? 'left'}`;
    const cached = this.geometryCache.get(cacheKey);
    if (cached) return cached;
    const extent = Math.max(1, lineWidth / 2);
    const range = findNumericRange(
      item.xValues,
      layout.xScale.fromPixel(layout.left - extent),
      layout.xScale.fromPixel(layout.right + extent),
    );
    // Adjacent observations preserve strokes and area intersections at plot edges.
    const interpolation = item.interpolation ?? defaultLineInterpolation;
    const smooth = interpolation === 'smooth';
    const neighbors = smooth ? 2 : 1;
    let start = Math.max(0, range.start - neighbors);
    let end = Math.min(item.xValues.length, range.end + neighbors);
    const dashed = resolveStrokePattern(item.lineStyle, item.lineDash).length > 0;
    // Exact mode retains the complete dashed path for pixel-sensitive exports.
    if (item.detail === 'exact' && dashed) {
      start = 0;
      end = item.xValues.length;
    }
    const valid = (index: number) =>
      isValueValidForScale(requiredAt(item.xValues, index), layout.xScale.type) &&
      isValueValidForScale(requiredAt(item.yValues, index), yScale.type);
    if (item.connectGaps) {
      while (start > 0 && !valid(start)) start -= 1;
      while (end < item.xValues.length && !valid(end - 1)) end += 1;
    }
    const segments: Array<Array<{ x: number; y: number }>> = [];
    let segment: Array<{ x: number; y: number }> = [];
    const width = Math.max(1, Math.floor(layout.right - layout.left));
    const stepped = item.interpolation?.startsWith('step-');
    const reduce = !stepped && item.detail !== 'exact' && !dashed && end - start > width * 2;
    const lengths = dashed ? this.getDashLengths(item, layout.xScale, yScale, seriesRevision) : null;
    const finishSegment = () => {
      if (segment.length) {
        const path = interpolateLine(segment, interpolation);
        if (path !== segment && lengths) this.dashOffsets.set(path, this.dashOffset(segment));
        segments.push(path);
      }
      segment = [];
    };
    visitLineSamples(item, start, end, layout.xScale, yScale, width, reduce, index => {
      if (!segment.length && lengths) this.dashOffsets.set(segment, requiredAt(lengths, index));
      const x = layout.xScale.toPixel(requiredAt(item.xValues, index));
      const y = yScale.toPixel(requiredAt(item.yValues, index));
      if (reduce && segment.length >= 2) {
        const last = requiredAt(segment, segment.length - 1);
        if (continuesStraight(requiredAt(segment, segment.length - 2), last, x, y)) {
          last.x = x;
          last.y = y;
          return;
        }
      }
      segment.push({ x, y });
    }, () => {
      if (!item.connectGaps) finishSegment();
    });
    finishSegment();
    this.geometryCache.set(cacheKey, segments);
    return segments;
  }

  private getDashLengths(
    item: PreparedCartesianSeries,
    x: NumericScale,
    y: NumericScale,
    seriesRevision: number,
  ): Float64Array {
    // Translation does not alter path length. Pan reuses this prefix; scale/data changes rebuild it.
    const key = `${seriesRevision}:${x.type}:${y.type}:${x.toPixel(2) - x.toPixel(1)}:${y.toPixel(2) - y.toPixel(1)}`;
    const cached = this.dashLengths.get(item.id);
    if (cached?.key === key) return cached.lengths;
    const lengths = new Float64Array(item.xValues.length);
    let previous = -1,
      distance = 0;
    for (let i = 0; i < lengths.length; i++) {
      if (
        !isValueValidForScale(requiredAt(item.xValues, i), x.type) ||
        !isValueValidForScale(requiredAt(item.yValues, i), y.type)
      ) {
        if (!item.connectGaps) {
          previous = -1;
          distance = 0;
        }
        continue;
      }
      if (previous >= 0) {
        const dx = x.toPixel(requiredAt(item.xValues, i)) - x.toPixel(requiredAt(item.xValues, previous));
        const dy = y.toPixel(requiredAt(item.yValues, i)) - y.toPixel(requiredAt(item.yValues, previous));
        distance += item.interpolation?.startsWith('step-') ? Math.abs(dx) + Math.abs(dy) : Math.hypot(dx, dy);
      }
      lengths[i] = distance;
      previous = i;
    }
    this.dashLengths.set(item.id, { key, lengths });
    return lengths;
  }
}
