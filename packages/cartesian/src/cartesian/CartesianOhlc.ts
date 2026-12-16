/** Builds open, high, low, and close mark geometry for Cartesian price series. */

import {
  type NumericScale, type RenderContext, requiredAt, canvasColors, defaultChartMetrics, fitMarkRadius, markPaint, presentationOf, volumeWeights,
} from '@fae-suite/charts-core';
import { drawOhlcGlyph } from '../ohlc/index.js';
import type { CartesianLayout } from './CartesianAxes.js';
import { findNumericRange, type PreparedCartesianSeries } from './CartesianData.js';
import type { OhlcPoint } from './CartesianTypes.js';

export function drawCartesianOhlc(
  context: RenderContext, layout: CartesianLayout, yScale: NumericScale, series: PreparedCartesianSeries,
  style: 'candlestick' | 'ohlc', bars: readonly OhlcPoint[], width: number,
  radius: number, hoveredX?: number,
  background: string = canvasColors.background,
  metrics = defaultChartMetrics,
  overlayOnly = false,
  cachedVolumeMaximum?: number,
  progress = 1,
): number {
  const range = overlayOnly && hoveredX !== undefined ? findNumericRange(series.xValues, hoveredX, hoveredX) : findNumericRange(series.xValues,
    layout.xScale.fromPixel(layout.left - width / 2), layout.xScale.fromPixel(layout.right + width / 2));
  const up = series.upColor ?? series.color;
  const down = series.downColor ?? canvasColors.negative;
  const volume = series.volume;
  let maximum = cachedVolumeMaximum ?? 0;
  if (volume) {
    const p = presentationOf(metrics);
    if (cachedVolumeMaximum === undefined) for (let i = range.start; i < range.end; i++) {
      const value = requiredAt(bars, i).volume;
      if (value !== undefined && Number.isFinite(value)) maximum = Math.max(maximum, value);
    }
    const ratio = Number.isFinite(volume.heightRatio) ? Math.max(0, Math.min(1, volume.heightRatio!)) : p.volumeHeight;
    if (maximum > 0 && ratio > 0) {
      const band = (layout.bottom - layout.top) * ratio;
      for (let i = range.start; i < range.end; i++) {
        const bar = requiredAt(bars, i);
        if (bar.volume === undefined || !Number.isFinite(bar.volume) || bar.volume <= 0) continue;
        const x = layout.xScale.toPixel(bar.time);
        if (!Number.isFinite(x)) continue;
        const height = progress * bar.volume / maximum * band / (1 + p.volumeHeadroom);
        const color = bar.close >= bar.open ? volume.upColor ?? up : volume.downColor ?? down;
        const paint = markPaint(color, background, hoveredX === bar.time, metrics, volumeWeights);
        context.drawRoundedRect(x - width / 2, layout.bottom - height, width, height, {
          ...paint, radius: fitMarkRadius(series.candleStyle?.radius ?? radius, width, height),
        });
      }
    }
  }
  for (let i = range.start; i < range.end; i++) {
    const bar = requiredAt(bars, i);
    if ((yScale.type === 'log' && bar.low <= 0) || (layout.xScale.type === 'log' && bar.time <= 0)) continue;
    const color = bar.close >= bar.open ? up : down;
    const open = yScale.toPixel(bar.open);
    const position = (value: number) => {
      const end = yScale.toPixel(value);
      return progress === 1 ? end : open + (end - open) * progress;
    };
    const firstWick = position(bar.high);
    const secondWick = position(bar.low);
    const hovered = hoveredX === bar.time;
    const appearance = series.candleStyle;
    const paint = markPaint(color, background, hovered, metrics);
    const bodyStroke = appearance?.bodyStrokeWidth;
    drawOhlcGlyph(context, style, {
      x: layout.xScale.toPixel(bar.time), open, high: Math.min(firstWick, secondWick),
      low: Math.max(firstWick, secondWick), close: position(bar.close), width,
      ...paint,
      strokeWidth: Math.min(width, style === 'ohlc' ? paint.strokeWidth : bodyStroke === undefined ? paint.strokeWidth :
        bodyStroke + (hovered ? metrics.markHoverStrokeWidth - metrics.markStrokeWidth : 0)),
      wickWidth: appearance?.wickWidth ?? metrics.axisStrokeWidth,
      radius: appearance?.radius ?? radius,
    });
  }
  return maximum;
}
