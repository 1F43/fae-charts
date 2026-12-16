/** Provides bar baseline, cartesian bar layout, and domain for cartesian bars. */

import {
  canvasColors, presentationOf, type ChartMetrics, defaultChartMetrics, defaultMarkRadius, fitMarkRadius, markPaint, requiredAt, type NumericScale,
  type RenderContext,
} from '@fae-suite/charts-core';
import type { CartesianLayout } from './CartesianAxes.js';
import { findNumericRange, isValueValidForScale, type PreparedCartesianSeries } from './CartesianData.js';

export function barBaseline(yScale: NumericScale): number {
  const domain = yScale.getDomain();
  return yScale.toPixel(yScale.type === 'log' ? domain.min : Math.min(domain.max, Math.max(domain.min, 0)));
}

export function drawCartesianBars(
  context: RenderContext,
  layout: CartesianLayout,
  yScale: NumericScale,
  item: PreparedCartesianSeries,
  placement: { width: number; offset: number },
  hoveredX?: number,
  markRadius = defaultMarkRadius,
  background: string = canvasColors.background,
  metrics = defaultChartMetrics,
  overlayOnly = false,
  progress = 1,
): void {
  const baseline = barBaseline(yScale);
  const { offset, width: barWidth } = placement;
  const basePaint = markPaint(item.color, background, false, metrics);
  const hoverPaint = markPaint(item.color, background, true, metrics);
  // Include half a bar plus its maximum stroke, so edge bars remain visible.
  const padding = barWidth + Math.abs(offset);
  const range = overlayOnly && hoveredX !== undefined ? findNumericRange(item.xValues, hoveredX, hoveredX) : findNumericRange(
    item.xValues,
    layout.xScale.fromPixel(layout.left - padding),
    layout.xScale.fromPixel(layout.right + padding),
  );
  for (let index = range.start; index < range.end; index += 1) {
    const x = layout.xScale.toPixel(requiredAt(item.xValues, index)) + offset;
    const end = yScale.toPixel(requiredAt(item.yValues, index));
    const y = progress === 1 ? end : baseline + (end - baseline) * progress;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const top = Math.min(y, baseline);
    const hovered = hoveredX !== undefined && item.xValues[index] === hoveredX;
    const paint = hovered ? hoverPaint : basePaint;
    const override = hovered ? item.barStyle?.hover : undefined;
    const height = Math.max(1, Math.abs(baseline - y));
    context.drawRoundedRect(x - barWidth / 2, top, barWidth, height, {
      fillColor: override?.fillColor ?? item.barStyle?.fillColor ?? paint.fillColor,
      strokeColor: override?.strokeColor ?? item.barStyle?.strokeColor ?? paint.strokeColor,
      strokeWidth: Math.max(0, Math.min(override?.strokeWidth ?? item.barStyle?.strokeWidth ?? paint.strokeWidth, barWidth)),
      radius: fitMarkRadius(item.barStyle?.radius ?? markRadius, barWidth, height),
    });
  }
}

export class CartesianBarLayout {
  private readonly barGroupDeltas = new Map<string, number>();
  clear(): void {
    this.barGroupDeltas.clear();
  }

  placement(
    layout: CartesianLayout,
    item: PreparedCartesianSeries,
    series: readonly PreparedCartesianSeries[],
    metrics?: ChartMetrics,
  ): { offset: number; width: number } {
    const plotWidth = Math.max(1, layout.right - layout.left);
    const p = presentationOf(metrics);
    const widthRatio = Math.max(0.05, Math.min(1, item.barWidthRatio ?? (item.ohlc ? p.candleWidthRatio : p.barWidthRatio)));
    const xDomain = layout.xScale.getDomain();
    const logarithmic = layout.xScale.type === 'log';
    const span = logarithmic ? Math.log10(xDomain.max) - Math.log10(xDomain.min) : xDomain.max - xDomain.min;
    const group =
      item.barGroup === undefined
        ? [item]
        : series.filter(
            (other) =>
              other.type === 'bar' &&
              other.barGroup === item.barGroup &&
              other.visible !== false &&
              other.xValues.length > 0,
          );
    const members = group.includes(item) ? group : [item];
    const minimumDelta =
      members.length > 1
        ? this.groupMinimumDelta(members, logarithmic)
        : logarithmic
          ? item.minLogXDelta
          : item.minXDelta;
    const slot = Number.isFinite(minimumDelta) ? Math.min(plotWidth, (minimumDelta / span) * plotWidth) : plotWidth;
    const subWidth = slot / members.length;
    const maxWidth = item.barWidthRatio != null ? plotWidth : item.ohlc ? p.candleMaxWidth : p.barMaxWidth;
    const width = Math.max(1, Math.min(subWidth * widthRatio, maxWidth));
    const offset = (members.indexOf(item) - (members.length - 1) / 2) * subWidth;
    return { offset, width };
  }

  private groupMinimumDelta(members: readonly PreparedCartesianSeries[], logarithmic: boolean): number {
    const key = `${logarithmic ? 'log' : 'linear'}:${members.map((member) => JSON.stringify(member.id)).join(',')}`;
    const cached = this.barGroupDeltas.get(key);
    if (cached !== undefined) return cached;
    const values: number[] = [];
    for (const member of members)
      for (const x of member.xValues)
        if (isValueValidForScale(x, logarithmic ? 'log' : 'linear')) values.push(logarithmic ? Math.log10(x) : x);
    values.sort((a, b) => a - b);
    let minimum = Number.POSITIVE_INFINITY;
    for (let index = 1; index < values.length; index += 1) {
      const delta = requiredAt(values, index) - requiredAt(values, index - 1);
      if (delta > 0) minimum = Math.min(minimum, delta);
    }
    this.barGroupDeltas.set(key, minimum);
    return minimum;
  }
}
