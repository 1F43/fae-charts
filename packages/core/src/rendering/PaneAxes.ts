/** Provides pane axis style, pane axis, and pane frame style for pane axes. */

import { plotValueToCoordinate, type PaneArea, type PaneRange } from '../interaction/PaneLayout.js';
import { canvasColors, defaultChartMetrics, presentationOf, type ChartMetrics } from '../theme/appearance.js';
import { snapPlotCoordinate } from './PlotStroke.js';
import type { RenderContext } from './RenderContext.js';

interface PaneScaleStyle {
  position?: 'left' | 'right';
  metrics?: ChartMetrics;
}

export interface PaneAxisStyle extends PaneScaleStyle {
  background?: string;
  borderColor?: string;
  separatorColor?: string;
  gap?: number;
  snap?: boolean;
}

export function drawPaneAxis(ctx: Pick<RenderContext, 'drawLine' | 'drawRect'>, area: PaneArea,
  canvasWidth: number, style: PaneAxisStyle = {}) {
  const left = style.position === 'left';
  const edge = left ? area.left : area.right;
  const width = left ? edge : canvasWidth - edge;
  const gap = style.gap ?? 0;
  if (gap > 0) ctx.drawRect(0, area.top - gap, canvasWidth, gap, { fillColor: style.separatorColor ?? canvasColors.border });
  if (area.bottom <= area.top) return;
  if (style.background && width > 0)
    ctx.drawRect(left ? 0 : edge, area.top, width, area.bottom - area.top, { fillColor: style.background });
  const strokeWidth = (style.metrics ?? defaultChartMetrics).axisStrokeWidth;
  if (strokeWidth <= 0) return;
  const x = style.snap === false ? edge : snapPlotCoordinate(edge, strokeWidth);
  ctx.drawLine(x, area.top, x, area.bottom, { color: style.borderColor ?? canvasColors.border, strokeWidth, cap: 'butt' });
}

export interface PaneFrameStyle {
  vertical?: PaneAxisStyle;
  horizontal?: Pick<PaneAxisStyle, 'metrics' | 'borderColor' | 'background' | 'snap'> & {
    height?: number;
    position?: 'top' | 'bottom';
  };
}

export function drawPaneFrame(ctx: Pick<RenderContext, 'drawLine' | 'drawRect'>, area: PaneArea,
  canvasWidth: number, { vertical, horizontal }: PaneFrameStyle) {
  if (vertical) drawPaneAxis(ctx, area, canvasWidth, vertical);
  if (!horizontal) return;
  const height = horizontal.height ?? 0;
  const top = horizontal.position === 'top';
  const edge = top ? area.top : area.bottom;
  const start = top ? edge - height : edge;
  if (height > 0 && horizontal.background)
    ctx.drawRect(area.left, start, Math.max(0, area.right - area.left), height, { fillColor: horizontal.background });
  const corner = horizontal.background ?? vertical?.background;
  if (vertical && height > 0 && corner) {
    const left = vertical.position === 'left';
    const width = left ? area.left : canvasWidth - area.right;
    if (width > 0) ctx.drawRect(left ? 0 : area.right, start, width, height, { fillColor: corner });
  }
  const strokeWidth = (horizontal.metrics ?? defaultChartMetrics).axisStrokeWidth;
  if (strokeWidth <= 0) return;
  const y = horizontal.snap === false ? edge : snapPlotCoordinate(edge, strokeWidth);
  ctx.drawLine(area.left, y, area.right, y, { color: horizontal.borderColor ?? canvasColors.border, strokeWidth });
}

export function drawPaneEndLabel(ctx: Pick<RenderContext, 'drawText'>, label: string, right: number, y: number,
  bounds: Pick<PaneArea, 'top' | 'bottom'>, width: number, fontSize: number, color: string) {
  const baseline = y + fontSize / 3;
  if (baseline - fontSize < bounds.top || baseline + fontSize / 3 > bounds.bottom) return;
  const x = right - width;
  ctx.drawText(label, x, baseline, { fontSize, color });
  return { x, y: baseline - fontSize, width, height: fontSize * 4 / 3 };
}

export interface PaneTickStyle extends PaneScaleStyle {
  fontSize: number;
  textColor?: string;
  gridColor?: string;
  tickColor?: string;
  tickLength?: number;
  inset?: number;
  grid?: boolean;
  labels?: boolean;
  endLabelWidth?: (text: string) => number;
  onTickDrawn?: (bounds: import('./axisBadge.js').BadgeBounds) => void;
  labelBounds?: Pick<PaneArea, 'top' | 'bottom'>;
  format: (value: number) => string;
  coordinate?: (value: number) => number | null;
  paintLabel?: (label: string, x: number, y: number, align: 'left' | 'right', baseline: 'middle') => void;
}

export function drawPaneTicks(ctx: Pick<RenderContext, 'drawLine' | 'drawText'>, area: PaneArea,
  canvasWidth: number, values: readonly number[] | PaneRange, style: PaneTickStyle) {
  const { fontSize, metrics = defaultChartMetrics } = style;
  const { gridStrokeWidth, gridDash, axisStrokeWidth } = metrics;
  const height = area.bottom - area.top;
  if (height <= 0) return;
  const left = style.position === 'left';
  const edge = left ? area.left : area.right;
  const inset = style.inset ?? metrics.axisLabelGap;
  const align = left || style.endLabelWidth ? 'right' : 'left';
  const x = left ? edge - inset : style.endLabelWidth ? canvasWidth - inset : edge + inset;
  const bounds = style.labelBounds ?? area;
  const spacing = Math.max(1, fontSize * presentationOf(metrics).labelLineHeight);
  const ticks = 'min' in values ? computeNiceTicks(values.min, values.max, Math.max(2, Math.floor(height / spacing))) : values;
  let previous = Infinity;
  for (const tick of ticks) {
    const y = style.coordinate ? style.coordinate(tick) : 'min' in values ? plotValueToCoordinate(tick, values, area) : null;
    if (y == null || !Number.isFinite(y) || y < area.top || y > area.bottom) continue;
    if (style.grid !== false && gridStrokeWidth > 0) {
      const row = snapPlotCoordinate(y, gridStrokeWidth);
      ctx.drawLine(area.left, row, area.right, row, { color: style.gridColor ?? canvasColors.grid, strokeWidth: gridStrokeWidth, dash: gridDash, cap: 'butt' });
    }
    if (style.labels === false || Math.abs(previous - y) < spacing ||
        y < bounds.top + fontSize / 2 || y > bounds.bottom - fontSize / 2) continue;
    previous = y;
    if (style.tickLength && axisStrokeWidth > 0) {
      const row = snapPlotCoordinate(y, axisStrokeWidth);
      ctx.drawLine(edge, row, edge + (left ? -1 : 1) * style.tickLength, row, {
        color: style.tickColor ?? style.gridColor ?? canvasColors.grid, strokeWidth: axisStrokeWidth,
      });
    }
    const label = style.format(tick);
    if (style.paintLabel) style.paintLabel(label, x, y, align, 'middle');
    else if (style.endLabelWidth) {
      const box = drawPaneEndLabel(ctx, label, x, y, bounds, style.endLabelWidth(label), fontSize, style.textColor ?? canvasColors.textMuted);
      if (box) style.onTickDrawn?.(box);
    } else ctx.drawText(label, x, y, { fontSize, color: style.textColor ?? canvasColors.textMuted, baseline: 'middle', align });
  }
}

export function computeNiceTicks(minValue: number, maxValue: number, targetCount: number): number[] {
  if (!Number.isFinite(minValue) || !Number.isFinite(maxValue)) return [];
  if (maxValue <= minValue) return [minValue];
  const span = maxValue - minValue;
  const roughStep = span / Math.max(1, targetCount - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(roughStep, Number.MIN_VALUE)))) || Number.MIN_VALUE;
  const residual = roughStep / magnitude;
  let step = magnitude;
  if (residual >= 7) step = 10 * magnitude;
  else if (residual >= 3) step = 5 * magnitude;
  else if (residual >= 1.5) step = 2 * magnitude;
  const first = Math.ceil(minValue / step);
  const count = Math.min(1000, Math.floor((maxValue + step * 0.5) / step) - first + 1);
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  const ticks: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const value = (first + index) * step;
    ticks.push(Number(decimals <= 100 ? value.toFixed(decimals) : value.toPrecision(15)));
  }
  return ticks;
}
