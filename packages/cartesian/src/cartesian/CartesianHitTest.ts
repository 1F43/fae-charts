/** Maps pointer coordinates to the Cartesian marks eligible for selection. */

import { type ChartTooltipDatumSnapshot, requiredAt } from '@fae-suite/charts-core';
import type { CartesianLayout } from './CartesianAxes.js';
import type { CartesianChartRenderer } from './CartesianChartRenderer.js';
import { findNearestNumericIndex, isValueValidForScale, type PreparedCartesianSeries } from './CartesianData.js';
import type { CartesianTooltipDatum, CartesianTooltipSeriesValue } from './CartesianTypes.js';

function tooltipValue(
  series: PreparedCartesianSeries,
  index: number,
  x: number,
  y: number,
): CartesianTooltipSeriesValue {
  const bar = series.ohlc?.[index];
  return { id: series.id, name: series.name, color: series.color, x, y, ...(bar ? { ohlc: { ...bar } } : {}) };
}

export function hitTestAxis(
  series: readonly PreparedCartesianSeries[],
  layout: CartesianLayout,
  x: number,
  y: number,
  renderer?: Pick<CartesianChartRenderer, 'getBarPlacement'>,
): ChartTooltipDatumSnapshot | null {
  const xValue = layout.xScale.fromPixel(x);
  const values: CartesianTooltipSeriesValue[] = [];
  let snappedX = x;
  let snappedValue = xValue;
  let anchorY = y;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let anchorId: string | undefined;
  let hoveredId: string | undefined;
  for (const item of series) {
    if (item.visible === false || item.includeInTooltip === false || item.xValues.length === 0) continue;
    const barOffset = item.type === 'bar' ? renderer?.getBarPlacement(item.id)?.offset ?? 0 : 0;
    const index = findNearestNumericIndex(item.xValues, barOffset ? layout.xScale.fromPixel(x - barOffset) : xValue);
    const pointX = requiredAt(item.xValues, index);
    const pointY = requiredAt(item.yValues, index);
    const yScale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (
      !yScale ||
      !isValueValidForScale(pointX, layout.xScale.type) ||
      !isValueValidForScale(item.ohlc?.[index]?.low ?? pointY, yScale.type)
    )
      continue;
    const pixelX = layout.xScale.toPixel(pointX) + barOffset;
    const pixelY = yScale.toPixel(pointY);
    const distance = Math.abs(pixelX - x);
    if (distance < nearestDistance || (distance === nearestDistance && Math.abs(pixelY - y) < Math.abs(anchorY - y))) {
      anchorId = item.id;
      nearestDistance = distance;
      snappedX = pixelX;
      snappedValue = pointX;
      anchorY = pixelY;
      hoveredId = item.type === 'bar' || item.ohlc ? item.id : undefined;
    }
    values.push(tooltipValue(item, index, pointX, pointY));
  }
  if (values.length === 0) return null;
  const datum: CartesianTooltipDatum = {
    x: snappedValue,
    ...(hoveredId && { hoveredId }),
    ...(anchorId && { anchorId }),
    values,
  };
  return { key: datum.x, anchor: { x: snappedX, y: anchorY }, data: datum };
}

export function hitTestNearest(
  series: readonly PreparedCartesianSeries[],
  layout: CartesianLayout,
  renderer: Pick<CartesianChartRenderer, 'getBarPlacement'>,
  x: number,
  y: number,
  hitRadius?: number,
): ChartTooltipDatumSnapshot | null {
  const xValue = layout.xScale.fromPixel(x);
  const radius = Math.max(0, hitRadius ?? Infinity);
  let nearestSeries: PreparedCartesianSeries | undefined;
  let nearestIndex = -1;
  let nearestX = x;
  let nearestY = y;
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestPriority = Number.NEGATIVE_INFINITY;
  for (const item of series) {
    if (item.visible === false || item.includeInTooltip === false || item.xValues.length === 0) continue;
    const yScale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (!yScale) continue;
    const priority = item.points && item.points.visible !== false ? 1 : 0;
    const bar = renderer.getBarPlacement(item.id);
    const offset = bar?.offset ?? 0;
    const halfWidth = (bar?.width ?? 0) / 2;
    const center = findNearestNumericIndex(item.xValues, bar ? layout.xScale.fromPixel(x - offset) : xValue);
    let left = center, right = center + 1;
    const projectX = (index: number) => {
      const value = item.xValues[index];
      return value === undefined || !isValueValidForScale(value, layout.xScale.type)
        ? Infinity : layout.xScale.toPixel(value) + offset;
    };
    let leftX = projectX(left), rightX = projectX(right);
    while (left >= 0 || right < item.xValues.length) {
      const leftDistance = Math.abs(leftX - x), rightDistance = Math.abs(rightX - x);
      if (Math.min(leftDistance, rightDistance) > Math.min(nearestDistance + 0.5, radius) + halfWidth) break;
      const useLeft = right >= item.xValues.length || (left >= 0 && leftDistance <= rightDistance);
      const index = useLeft ? left-- : right++;
      const pixelX = useLeft ? leftX : rightX;
      if (useLeft) leftX = projectX(left);
      else rightX = projectX(right);
      if (!Number.isFinite(pixelX)) continue;
      const pointY = requiredAt(item.yValues, index);
      const observation = item.ohlc?.[index];
      if (!isValueValidForScale(observation?.low ?? pointY, yScale.type)) continue;
      const pixelY = yScale.toPixel(pointY);
      const first = observation ? yScale.toPixel(observation.high) : pixelY;
      const second = observation ? yScale.toPixel(observation.low) : bar?.baseline ?? pixelY;
      const top = Math.min(first, second);
      const bottom = Math.max(first, second);
      const distance = bar
        ? Math.hypot(Math.max(0, Math.abs(pixelX - x) - halfWidth), Math.max(0, top - y, y - bottom))
        : Math.hypot(pixelX - x, pixelY - y);
      if (priority === nearestPriority && distance > nearestDistance) continue;
      if (distance > radius || distance > nearestDistance + 0.5) continue;
      if (Math.abs(distance - nearestDistance) <= 0.5 && priority < nearestPriority) continue;
      nearestDistance = distance;
      nearestPriority = priority;
      nearestX = pixelX;
      nearestY = pixelY;
      nearestSeries = item;
      nearestIndex = index;
    }
  }
  if (!nearestSeries) return null;
  const nearest = tooltipValue(nearestSeries, nearestIndex,
    requiredAt(nearestSeries.xValues, nearestIndex), requiredAt(nearestSeries.yValues, nearestIndex));
  const datum: CartesianTooltipDatum = { x: nearest.x, values: [nearest] };
  return { key: nearest.x, anchor: { x: nearestX, y: nearestY }, data: datum };
}
