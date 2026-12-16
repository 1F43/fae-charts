/** Defines axis badge fields for left, top, and right. */

import { snapPlotCoordinate } from './PlotStroke.js';
import type { RenderContext } from './RenderContext.js';
import { crosshairColors, defaultChartMetrics, presentationOf, type ChartMetrics } from '../theme/appearance.js';

export interface PlotBounds {
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type BadgeBounds = { x: number; y: number; width: number; height: number };

export function badgeIntersects(a: BadgeBounds, b: BadgeBounds, gap = 0) {
  return a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
}

export function maskAxisTicks(context: RenderContext, ticks: readonly BadgeBounds[], bounds: BadgeBounds,
  fillColor: string, gap: number, onMasked?: (index: number) => void) {
  for (let i = ticks.length - 1; i >= 0; i--) {
    const tick = ticks[i]!;
    if (!badgeIntersects(bounds, tick, gap)) continue;
    context.drawRect(tick.x - gap, tick.y - gap, tick.width + 2 * gap, tick.height + 2 * gap, { fillColor });
    onMasked?.(i);
  }
}

export function axisBadgeSpacing(fontSize: number, metrics?: ChartMetrics) {
  const p = presentationOf(metrics);
  return { gap: Math.round(fontSize * p.badgeGapRatio), height: Math.ceil(fontSize * p.badgeHeightRatio), padding: Math.ceil(fontSize * p.badgePaddingRatio) };
}

export function fitChartLabel(text: string, limit: number, measure: (value: string) => number): string {
  if (measure(text) <= limit) return text;
  const characters = Array.from(text);
  let low = 0, high = characters.length;
  while (low < high) {
    const count = Math.ceil((low + high) / 2);
    if (measure(characters.slice(0, count).join('') + '…') <= limit) low = count;
    else high = count - 1;
  }
  return characters.slice(0, low).join('') + '…';
}

export function drawAxisBadge(
  context: RenderContext, plot: PlotBounds, side: 'left' | 'right' | 'top' | 'bottom',
  coordinate: number, label: string, fontSize: number, radius: number,
  fillColor: string, textColor: string, occupied: readonly BadgeBounds[] = [],
  options: { metrics?: ChartMetrics; fallbackInside?: boolean; preferInside?: boolean; beforeDraw?(bounds: BadgeBounds): void } = {},
): BadgeBounds | undefined {
  if (!label) return;
  const { gap, height, padding } = axisBadgeSpacing(fontSize, options.metrics);
  const horizontal = side === 'top' || side === 'bottom';
  const font = context.getFont(fontSize);
  const measure = (text: string) => Math.ceil(context.measureText(text, fontSize, font));
  let text = label;
  let textWidth = measure(text);
  const gutter = { top: plot.top, bottom: plot.height - plot.bottom, left: plot.left, right: plot.width - plot.right }[side];
  const fitsGutter = gutter >= (horizontal ? height : textWidth + 2 * padding + 2 * gap);
  const inside = options.preferInside || (!fitsGutter && options.fallbackInside);
  if (!inside && horizontal && !fitsGutter) return;
  if ((inside || !horizontal) && plot.bottom - plot.top < height + 2 * gap) return;
  const maxWidth = (inside || horizontal ? plot.right - plot.left : gutter) - gap * 2;
  if (maxWidth < 2 * padding + fontSize) return;
  if (textWidth + 2 * padding > maxWidth) {
    text = fitChartLabel(text, maxWidth - 2 * padding, measure);
    textWidth = measure(text);
    if (textWidth + 2 * padding > maxWidth) return;
  }
  const width = textWidth + 2 * padding;
  const naturalX = horizontal ? coordinate - width / 2 : side === 'right'
    ? (inside ? plot.right - gap - width : plot.right + gap)
    : (inside ? plot.left + gap : plot.left - gap - width);
  const marginY = horizontal && !inside ? Math.min(gap, (gutter - height) / 2) : gap;
  const naturalY = !horizontal ? coordinate - height / 2 : side === 'top'
    ? (inside ? plot.top + gap : plot.top - marginY - height)
    : (inside ? plot.bottom - gap - height : plot.bottom + marginY);
  const keepXInPlot = inside || horizontal;
  const keepYInPlot = inside || !horizontal;
  const x = Math.max((keepXInPlot ? plot.left : 0) + gap, Math.min(naturalX, (keepXInPlot ? plot.right : plot.width) - gap - width));
  const y = Math.max((keepYInPlot ? plot.top : 0) + marginY, Math.min(naturalY, (keepYInPlot ? plot.bottom : plot.height) - marginY - height));
  const bounds = { x, y, width, height };
  if (occupied.some(box => badgeIntersects(bounds, box, gap))) return;
  options.beforeDraw?.(bounds);
  context.drawRoundedRect(x, y, width, height, { fillColor, radius });
  context.drawText(text, x + width / 2, y + height / 2, { color: textColor, fontSize, font, align: 'center', baseline: 'middle' });
  return bounds;
}

export function drawCrosshairLines(context: RenderContext, plot: PlotBounds, x: number, y: number,
  color = crosshairColors.line, horizontal = true, metrics = defaultChartMetrics, vertical = true) {
  const { crosshairStrokeWidth: strokeWidth, crosshairDash: dash } = metrics;
  if (!strokeWidth) return;
  const line = { color, strokeWidth, dash, cap: 'butt' as const };
  if (vertical) {
    const column = snapPlotCoordinate(x, strokeWidth);
    context.drawLine(column, plot.top, column, plot.bottom, line);
  }
  if (horizontal) {
    const row = snapPlotCoordinate(y, strokeWidth);
    context.drawLine(plot.left, row, plot.right, row, line);
  }
}

export interface CrosshairBadge {
  side: 'left' | 'right' | 'top' | 'bottom';
  position: number;
  label: string;
  preferInside?: boolean;
  beforeDraw?(bounds: BadgeBounds): void;
}

export function drawCrosshairBadges(context: RenderContext, plot: PlotBounds, style: {
  fontSize: number; radius: number; metrics?: ChartMetrics; background?: string; text?: string;
}, ...labels: (CrosshairBadge | undefined)[]) {
  const occupied: BadgeBounds[] = [];
  for (const badge of labels) {
    if (!badge) continue;
    const bounds = drawAxisBadge(context, plot, badge.side, badge.position, badge.label, style.fontSize, style.radius,
      style.background ?? crosshairColors.background, style.text ?? crosshairColors.text, occupied,
      { metrics: style.metrics, fallbackInside: true, preferInside: badge.preferInside, beforeDraw: badge.beforeDraw });
    if (bounds) occupied.push(bounds);
  }
  return occupied;
}
