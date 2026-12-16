/** Provides latest visible x, retain view domains, and same inputs for cartesian render inputs. */

import { presentationOf, percentage, type ChartMetrics, NumericScale, requiredAt, resolveStrokePattern, type RenderPaint } from '@fae-suite/charts-core';
import { type CartesianLayout, type CartesianViewDomains } from './CartesianAxes.js';
import {
  isValueValidForScale,
  type NormalizedCartesianSeries,
  type PreparedCartesianSeries,
} from './CartesianData.js';
import type { CartesianChartOptions, CartesianChartStyle } from './CartesianTypes.js';

export function latestVisibleX(series: readonly PreparedCartesianSeries[]): number | null {
  let latest = Number.NEGATIVE_INFINITY;
  for (const item of series) {
    if (item.visible === false) continue;
    latest = Math.max(latest, item.xSummary.max);
  }
  return Number.isFinite(latest) ? latest : null;
}

const VIEW_AXES = [
  ['x', 'xAxis'],
  ['y', 'yAxis'],
  ['yRight', 'yAxisRight'],
] as const;

export function retainViewDomains(
  domains: CartesianViewDomains,
  previous: CartesianChartOptions,
  next: CartesianChartOptions,
): CartesianViewDomains {
  let result = domains;
  for (const [key, axis] of VIEW_AXES) {
    const domain = domains[key];
    if (!domain) continue;
    const type = next[axis]?.type ?? 'linear';
    const valid =
      (previous[axis]?.type ?? 'linear') === type &&
      domain.min < domain.max &&
      isValueValidForScale(domain.min, type) &&
      isValueValidForScale(domain.max, type);
    if (valid) continue;
    if (result === domains) result = { ...domains };
    delete result[key];
  }
  return result;
}

export function sameInputs(previous: readonly unknown[], next: readonly unknown[]): boolean {
  return previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
}

export function areaPaint(
  item: PreparedCartesianSeries,
  layout: CartesianLayout,
  yScale: NumericScale,
  baseline: number,
  metrics?: ChartMetrics,
): RenderPaint {
  const paint = item.area?.fill;
  if (!paint) return 'color-mix(in srgb, ' + item.color + ' ' + percentage(presentationOf(metrics).areaOpacity) + ', transparent)';
  if (typeof paint === 'string' || paint.coordinates === 'absolute') return paint;
  // Culling changes the submitted polygon's bounds. Anchor relative gradients
  // to the full series bounds so zooming cannot recolor unchanged observations.
  const bounds = requiredAt(
    item.plotBounds,
    (layout.xScale.type === 'log' ? 1 : 0) + (yScale.type === 'log' ? 2 : 0),
  );
  const left = layout.xScale.toPixel(bounds.minX);
  const right = layout.xScale.toPixel(bounds.maxX);
  const firstY = yScale.toPixel(bounds.minY);
  const secondY = yScale.toPixel(bounds.maxY);
  const top = Math.min(firstY, secondY, baseline);
  const bottom = Math.max(firstY, secondY, baseline);
  return {
    ...paint,
    coordinates: 'absolute',
    x0: left + paint.x0 * (right - left),
    y0: top + paint.y0 * (bottom - top),
    x1: left + paint.x1 * (right - left),
    y1: top + paint.y1 * (bottom - top),
  };
}

// Capture values rather than option object references: callers may mutate their
// option objects between updates. Keep colors/tooltip/paint out of geometry keys.
export function layoutInputs(
  options: CartesianChartOptions,
  series: readonly PreparedCartesianSeries[],
  style: CartesianChartStyle,
): unknown[] {
  const result: unknown[] = [
    options.locale, options.maxDecimalPlaces,
    JSON.stringify(options.xAxis?.time),
    style.fontSize,
    style.fontFamily,
    style.metrics,
    options.showAxes,
    options.legend,
    Boolean(options.yAxisRight),
    options.xAxis?.position,
    options.yAxis?.position,
    options.showCrosshairLabels,
    options.crosshair?.xLabel,
    options.crosshair?.yLabel,
    options.markerLines?.some(marker => marker.axis === 'x' && marker.axisLabel) ?? false,
    options.markerLines?.some(marker => marker.axis === 'y' && marker.axisLabel) ?? false,
  ];
  for (const axis of [options.xAxis, options.yAxis, options.yAxisRight]) {
    result.push(
      axis?.type,
      axis?.min,
      axis?.max,
      axis?.includeZero,
      axis?.padding,
      axis?.targetTickCount,
      axis?.format,
      axis?.title,
      axis?.labels,
      axis?.reverse,
    );
  }
  result.push(
    options.plotInsets?.left,
    options.plotInsets?.right,
    options.plotInsets?.top,
    options.plotInsets?.bottom,
  );
  for (const item of series) {
    result.push(item.id, item.visible, item.yAxis);
    const yAxis = item.yAxis === 'right' ? options.yAxisRight : options.yAxis;
    if (!Number.isFinite(options.xAxis?.min) || !Number.isFinite(options.xAxis?.max))
      result.push(...Object.values(item.xSummary));
    if (!Number.isFinite(yAxis?.min) || !Number.isFinite(yAxis?.max))
      result.push(...Object.values(item.ySummary));
    if (item.type === 'bar') result.push(item.minXDelta, item.minLogXDelta, item.barGroup);
  }
  return result;
}

export function geometryInputs(series: readonly NormalizedCartesianSeries[]): unknown[] {
  const result: unknown[] = [];
  for (const item of series)
    result.push(
      item.id,
      item.xValues,
      item.yValues,
      item.dataRevision,
      Number.isFinite(item.dataRevision) ? undefined : (item as PreparedCartesianSeries).ySummary,
      item.yAxis,
      item.connectGaps,
      item.detail,
      item.lineWidth,
      item.interpolation,
      Boolean(resolveStrokePattern(item.lineStyle, item.lineDash).length),
      item.area?.baseline,
    );
  return result;
}
