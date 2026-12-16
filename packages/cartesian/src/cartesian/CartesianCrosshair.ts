/** Draws the crosshair and axis badges at the active pointer position. */

import {
  formatChartValue, type RenderContext, drawCrosshairBadges, drawCrosshairLines, type BadgeBounds,
} from '@fae-suite/charts-core';
import { eraseBadgeTicks, type CartesianLayout } from './CartesianAxes.js';
import type { CartesianChartOptions, CartesianChartStyle } from './CartesianTypes.js';

export function drawCartesianCrosshair(
  context: RenderContext, layout: CartesianLayout, options: CartesianChartOptions,
  style: CartesianChartStyle, x: number, y: number, value: number, radius: number, onRightAxis: boolean,
): BadgeBounds[] {
  const badges: BadgeBounds[] = [];
  if (options.showCrosshair === false || x < layout.left || x > layout.right) return badges;
  y = Math.max(layout.top, Math.min(y, layout.bottom));
  if (!layout.axisOnly) drawCrosshairLines(context, layout, x, y, style.crosshairColor,
    options.crosshair?.horizontal ?? (options.showCrosshair === true || options.showCrosshairLabels === true), style.metrics);
  if (!options.showCrosshairLabels || options.showAxes === false) return badges;
  const beforeDraw = (bounds: BadgeBounds) => eraseBadgeTicks(context, layout, style, bounds);
  const right = onRightAxis && layout.yScaleRight;
  const scale = right || layout.yScale;
  const format = (right ? options.yAxisRight : options.yAxis)?.format ?? ((v: number) => formatChartValue(v, options.locale, options.maxDecimalPlaces));
  return drawCrosshairBadges(context, layout, { fontSize: style.fontSize, metrics: style.metrics, radius,
    background: style.crosshairLabelBackground, text: style.crosshairLabelText },
    options.crosshair?.xLabel === false ? undefined : { side: layout.xAxisPosition, position: x, label: layout.xFormat(value), beforeDraw },
    options.crosshair?.yLabel === false ? undefined : { side: right ? 'right' : layout.yAxisPosition, position: y, label: format(scale.fromPixel(y)), beforeDraw });
}
