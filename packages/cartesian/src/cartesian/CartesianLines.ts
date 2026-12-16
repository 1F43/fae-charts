/** Connects cartesian axes, cartesian data, and cartesian line geometry for cartesian lines. */

import { requiredAt, type NumericScale, type RenderContext, defaultChartMetrics } from '@fae-suite/charts-core';
import type { CartesianLayout } from './CartesianAxes.js';
import { findNumericRange, isValueValidForScale, type PreparedCartesianSeries } from './CartesianData.js';
import { CartesianLineGeometry } from './CartesianLineGeometry.js';
import { areaPaint } from './CartesianRenderInputs.js';

export class CartesianLines {
  private readonly lineGeometry = new CartesianLineGeometry();
  private readonly areaGeometryCache = new Map<string, Array<{ x: number; y: number }>>();
  clear(): void {
    this.lineGeometry.clear();
    this.areaGeometryCache.clear();
  }
  forget(id: string): void {
    const prefix = `${JSON.stringify(id)}:`;
    this.lineGeometry.forget(id);
    for (const key of this.areaGeometryCache.keys()) if (key.startsWith(prefix)) this.areaGeometryCache.delete(key);
  }

  draw(
    context: RenderContext,
    layout: CartesianLayout,
    yScale: NumericScale,
    item: PreparedCartesianSeries,
    revision: string,
    seriesRevision: number,
    showLinePoints: boolean,
    metrics = defaultChartMetrics,
  ): void {
    const lineWidth = item.lineWidth ?? metrics.lineWidth;
    const segments =
      item.lineVisible !== false || item.area
        ? this.lineGeometry.getSegments(layout, item, revision, seriesRevision, lineWidth)
        : [];
    const domain = yScale.getDomain();
    const baselineValue =
      item.area?.baseline === 'domain-min' || item.area?.baseline == null ? domain.min : item.area.baseline;
    const baseline = yScale.toPixel(baselineValue);
    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex += 1) {
      const segment = requiredAt(segments, segmentIndex);
      if (segment.length < 2) continue;
      if (item.area && Number.isFinite(baseline)) {
        const areaKey = `${JSON.stringify(item.id)}:${revision}:${layout.width}:${layout.height}:${baseline}:${segmentIndex}`;
        let area = this.areaGeometryCache.get(areaKey);
        if (!area) {
          area = [
            { x: requiredAt(segment, 0).x, y: baseline },
            ...segment,
            { x: requiredAt(segment, segment.length - 1).x, y: baseline },
          ];
          this.areaGeometryCache.set(areaKey, area);
        }
        context.drawPath(area, {
          fillColor: areaPaint(item, layout, yScale, baseline, metrics),
          closed: true,
          geometryKey: `cartesian:${item.id}:area:${revision}:${layout.width}:${layout.height}:${segmentIndex}`,
        });
      }
      if (item.lineVisible !== false) {
        context.drawPath(segment, {
          strokeColor: item.color,
          strokeWidth: lineWidth,
          dash: item.lineDash,
          lineStyle: item.lineStyle,
          cap: 'round',
          join: 'round',
          dashOffset: this.lineGeometry.dashOffset(segment),
          geometryKey: `cartesian:${item.id}:line:${revision}:${layout.width}:${layout.height}:${segmentIndex}`,
        });
      }
    }
    drawPoints(context, layout, yScale, item, showLinePoints, metrics.pointRadius);
  }
}

function drawPoints(
  context: RenderContext,
  layout: CartesianLayout,
  yScale: NumericScale,
  item: PreparedCartesianSeries,
  showLinePoints: boolean,
  pointRadius: number,
): void {
  const pointStyle = item.points;
  const pointsVisible = pointStyle?.visible ?? (Boolean(pointStyle) || showLinePoints);
  if (!pointsVisible) return;
  const radius = Math.max(0, pointStyle?.radius ?? pointRadius);
  const hideOverlaps = pointStyle?.overlap === 'hide';
  const requiredDistance = radius * 2 + Math.max(0, pointStyle?.minimumGap ?? 0);
  let lastDrawnX = Number.NEGATIVE_INFINITY;
  let lastDrawnY = Number.NEGATIVE_INFINITY;
  const markerExtent = radius + Math.max(0, pointStyle?.strokeWidth ?? 0) / 2;
  const range = findNumericRange(
    item.xValues,
    layout.xScale.fromPixel(layout.left - markerExtent),
    layout.xScale.fromPixel(layout.right + markerExtent),
  );
  const firstPointIndex = pointStyle?.show === 'last' ? Math.max(range.start, item.xValues.length - 1) : range.start;
  for (let index = firstPointIndex; index < range.end; index += 1) {
    const xValue = requiredAt(item.xValues, index);
    const yValue = requiredAt(item.yValues, index);
    if (!isValueValidForScale(xValue, layout.xScale.type) || !isValueValidForScale(yValue, yScale.type)) continue;
    const x = layout.xScale.toPixel(xValue);
    const y = yScale.toPixel(yValue);
    if (
      x < layout.left - markerExtent ||
      x > layout.right + markerExtent ||
      y < layout.top - markerExtent ||
      y > layout.bottom + markerExtent
    )
      continue;
    if (hideOverlaps && Number.isFinite(lastDrawnX)) {
      const distance = Math.hypot(x - lastDrawnX, y - lastDrawnY);
      if (distance < requiredDistance) continue;
    }
    context.drawCircle(x, y, radius, {
      fillColor: pointStyle?.fillColor ?? item.color,
      strokeColor: pointStyle?.strokeColor,
      strokeWidth: pointStyle?.strokeWidth,
    });
    lastDrawnX = x;
    lastDrawnY = y;
  }
}
