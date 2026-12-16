/** Connects spatial math and spatial chart types for spatial grid. */

import { badgeIntersects, type BadgeBounds, presentationOf, formatNumericTick, type NumericScale, type RenderContext, defaultChartMetrics } from '@fae-suite/charts-core';
import { projectPoint, type Matrix4 } from './SpatialMath.js';
import type { SpatialChartOptions } from './SpatialChartTypes.js';

export function drawSpatialGrid(
  context: RenderContext,
  width: number,
  height: number,
  clear: boolean,
  options: SpatialChartOptions,
  matrix: Matrix4,
  xScale: NumericScale,
  yScale: NumericScale,
  zScale: NumericScale,
  beforeLabels?: () => void,
) {
  // The retained point plane owns the chart background. Keeping this plane
  // transparent lets grid lines and labels compose above WebGL reliably in
  // Electron instead of depending on accelerated-canvas alpha ordering.
  if (clear) context.clear('transparent');
  const { gridStrokeWidth, gridDash, axisStrokeWidth, axisLabelGap } = options.style.metrics ?? defaultChartMetrics;
  const project = (x: number, y: number, z: number) => projectPoint(matrix, x, y, z, width, height);
  const nearX = project(1, -1, 0).depth < project(-1, -1, 0).depth ? 1 : -1;
  const nearY = project(0, -1, 1).depth < project(0, -1, -1).depth ? 1 : -1;
  const leftEdge = project(-nearX, -1, nearY).x < project(nearX, -1, -nearY).x;
  const verticalX = leftEdge ? -nearX : nearX;
  const verticalY = !leftEdge ? -nearY : nearY;
  const line = (a: readonly [number, number, number], b: readonly [number, number, number], axis = false) => {
    if (axis ? options.showAxes === false : options.showGrid === false) return;
    const strokeWidth = axis ? axisStrokeWidth : gridStrokeWidth;
    if (!strokeWidth) return;
    const pa = project(...a);
    const pb = project(...b);
    if (pa.depth < -1 || pa.depth >= 1 || pb.depth < -1 || pb.depth >= 1) return;
    context.drawLine(pa.x, pa.y, pb.x, pb.y, {
      color: axis ? options.style.axisColor : options.style.gridColor,
      strokeWidth,
      dash: axis ? undefined : gridDash,
      cap: 'butt',
    });
  };
  const { labelLineHeight, labelGap, legendBand, spatialGridDivisions } = presentationOf(options.style.metrics);
  const divisions = Math.max(1, Math.min(100, Math.round(spatialGridDivisions)));
  for (let index = 0; index <= divisions; index += 1) {
    const value = -1 + (index * 2) / divisions;
    line([-1, -1, value], [1, -1, value]);
    line([value, -1, -1], [value, -1, 1]);
    const side = verticalX;
    line([side, -1, value], [side, 1, value]);
    line([side, value, -1], [side, value, 1]);
  }
  line([-1, -1, nearY], [1, -1, nearY], true);
  line([verticalX, -1, verticalY], [verticalX, 1, verticalY], true);
  line([nearX, -1, -1], [nearX, -1, 1], true);
  beforeLabels?.();
  if (options.showAxes === false) return;

  const xFormat = options.xAxis?.format ?? ((value: number) => formatNumericTick(value, options.locale, options.maxDecimalPlaces));
  const yFormat = options.yAxis?.format ?? ((value: number) => formatNumericTick(value, options.locale, options.maxDecimalPlaces));
  const zFormat = options.zAxis?.format ?? ((value: number) => formatNumericTick(value, options.locale, options.maxDecimalPlaces));
  const topInset = options.legend ? legendBand : 0;
  const fontSize = options.style.fontSize;
  const text = options.style.textColor;
  const muted = options.style.textMutedColor;
  const offsetFromEdge = (point: ReturnType<typeof project>, xAxis: boolean, gap: number) => {
    const a = xAxis ? project(-1, -1, nearY) : project(nearX, -1, -1);
    const b = xAxis ? project(1, -1, nearY) : project(nearX, -1, 1);
    const dx = b.x - a.x, dy = b.y - a.y;
    const center = project(0, 0, 0);
    const sign = Math.sign((point.y - center.y) * dx - (point.x - center.x) * dy);
    const scale = gap * sign / (Math.hypot(dx, dy) || 1);
    return { x: point.x - dy * scale, y: point.y + dx * scale };
  };
  const occupied: BadgeBounds[] = [];
  const lineHeight = fontSize * labelLineHeight;
  const label = (value: string | undefined, center: { x: number; y: number }, align: 'center' | 'left' | 'right',
    baseline: 'top' | 'middle', title = false) => {
    if (!value) return;
    const size = context.measureText(value, fontSize, context.getFont(fontSize));
    const left = center.x - size / 2, top = center.y - lineHeight / 2;
    const x = title ? Math.min(width - labelGap - size, Math.max(labelGap, left)) : left;
    const y = title ? Math.min(height - labelGap - lineHeight, Math.max(topInset + labelGap, top)) : top;
    const bounds = { x, y, width: size, height: lineHeight };
    if (x < labelGap || y < topInset + labelGap || x + size > width - labelGap || y + lineHeight > height - labelGap) return;
    if (occupied.some(other => badgeIntersects(bounds, other, labelGap))) return;
    occupied.push(bounds);
    context.drawText(value, align === 'left' ? x : align === 'right' ? x + size : x + size / 2,
      y + (lineHeight - (baseline === 'top' ? fontSize : 0)) / 2, { color: title ? muted : text, fontSize, align, baseline });
  };
  const gap = 2 * axisLabelGap + 2 * lineHeight;
  const xMiddle = project(0, -1, nearY), yMiddle = project(nearX, -1, 0);
  const top = project(verticalX, 1, verticalY);
  label(options.xAxis?.title, offsetFromEdge(xMiddle, true, gap), 'center', 'middle', true);
  label(options.yAxis?.title, offsetFromEdge(yMiddle, false, gap), 'center', 'middle', true);
  label(options.zAxis?.title, { x: top.x, y: top.y - axisLabelGap - fontSize }, 'center', 'middle', true);
  const tickGap = axisLabelGap + lineHeight / 2;
  for (const tick of xScale.ticks(options.xAxis?.targetTickCount ?? divisions)) {
    const point = project(xScale.toPixel(tick), -1, nearY);
    label(xFormat(tick), offsetFromEdge(point, true, tickGap), 'center', 'top');
  }
  for (const tick of yScale.ticks(options.yAxis?.targetTickCount ?? divisions)) {
    const point = project(nearX, -1, yScale.toPixel(tick));
    label(yFormat(tick), offsetFromEdge(point, false, tickGap), 'right', 'top');
  }
  for (const tick of zScale.ticks(options.zAxis?.targetTickCount ?? divisions)) {
    const point = project(verticalX, zScale.toPixel(tick), verticalY);
    const value = zFormat(tick);
    const half = context.measureText(value, fontSize, context.getFont(fontSize)) / 2;
    label(value, { x: point.x - axisLabelGap - half, y: point.y }, 'left', 'middle');
  }
}
