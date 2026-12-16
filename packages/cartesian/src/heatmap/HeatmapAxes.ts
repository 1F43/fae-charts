/** Paints heatmap axes and grid lines and records label bounds for crosshair badges. */

import { defaultChartMetrics, presentationOf, requiredAt, snapPlotCoordinate, type BadgeBounds, type LineOptions, type RenderContext } from '@fae-suite/charts-core';
import type { HeatmapLayout } from './HeatmapChartRenderer.js';
import type { HeatmapChartOptions, HeatmapChartStyle } from './HeatmapTypes.js';

export function drawHeatmapAxes<T>(
  context: RenderContext, layout: HeatmapLayout, style: HeatmapChartStyle,
  options: HeatmapChartOptions<T>, ticks: BadgeBounds[],
  formatCategory: (axis: 'x' | 'y', category: string, index: number) => string,
): void {
  ticks.length = 0;
  const size = style.fontSize;
  const p = presentationOf(style.metrics);
  const { axisStrokeWidth, axisLabelGap } = style.metrics ?? defaultChartMetrics;
  const xAbove = layout.xAxisPosition === 'top', yAfter = layout.yAxisPosition === 'right';
  const xAxis = xAbove ? layout.top : layout.bottom, yAxis = yAfter ? layout.right : layout.left;
  if (axisStrokeWidth > 0) context.drawLine(snapPlotCoordinate(yAxis, axisStrokeWidth), layout.top, snapPlotCoordinate(yAxis, axisStrokeWidth), layout.bottom, {
    color: style.axisColor,
    strokeWidth: axisStrokeWidth,
    cap: 'butt',
  });
  if (axisStrokeWidth > 0) context.drawLine(layout.left, snapPlotCoordinate(xAxis, axisStrokeWidth), layout.right, snapPlotCoordinate(xAxis, axisStrokeWidth), {
    color: style.axisColor,
    strokeWidth: axisStrokeWidth,
    cap: 'butt',
  });
  for (let index = Math.max(0, Math.ceil(layout.window.x.min - 0.5)); index < options.xAxis.categories.length
    && index + 0.5 <= layout.window.x.max; index += layout.xLabelStride) {
    const x = layout.xPixel(index + 0.5);
    const label = formatCategory('x', requiredAt(options.xAxis.categories, index), index);
    const width = context.measureText(label, size, context.getFont(size, options.xAxis.labelFontWeight));
    if (x - width / 2 < layout.left || x + width / 2 > layout.right) continue;
    ticks.push({ x: x - width / 2, y: xAxis + (xAbove ? -axisLabelGap - size : axisLabelGap), width, height: size });
    context.drawText(
      label,
      x,
      xAxis + (xAbove ? -axisLabelGap : axisLabelGap),
      {
        color: style.textColor,
        fontSize: style.fontSize,
        font: context.getFont(style.fontSize, options.xAxis.labelFontWeight),
        align: 'center',
        baseline: xAbove ? 'bottom' : 'top',
      },
    );
  }
  for (let index = Math.max(0, Math.ceil(layout.window.y.min - 0.5)); index < options.yAxis.categories.length
    && index + 0.5 <= layout.window.y.max; index += layout.yLabelStride) {
    const y = layout.yPixel(index + 0.5);
    const label = formatCategory('y', requiredAt(options.yAxis.categories, index), index);
    if (y - size / 2 < layout.top || y + size / 2 > layout.bottom) continue;
    const width = context.measureText(label, size, context.getFont(size, options.yAxis.labelFontWeight));
    ticks.push({ x: yAxis + (yAfter ? axisLabelGap : -width - axisLabelGap), y: y - size / 2, width, height: size });
    context.drawText(
      label,
      yAxis + (yAfter ? axisLabelGap : -axisLabelGap),
      y,
      {
        color: style.textColor,
        fontSize: style.fontSize,
        font: context.getFont(style.fontSize, options.yAxis.labelFontWeight),
        align: yAfter ? 'left' : 'right',
        baseline: 'middle',
      },
    );
  }
  if (options.yAxis.title) {
    context.drawText(options.yAxis.title, layout.left, p.axisTitleInset, {
      color: style.textMutedColor,
      fontSize: style.fontSize,
      align: 'left',
      baseline: 'top',
    });
  }
  if (options.xAxis.title) {
    context.drawText(options.xAxis.title, (layout.left + layout.right) / 2, xAbove ? p.axisTitleInset : layout.height - p.axisTitleInset, {
      color: style.textMutedColor,
      fontSize: style.fontSize,
      align: 'center',
      baseline: xAbove ? 'top' : 'bottom',
    });
  }
}

export function drawHeatmapGrid(context: RenderContext, layout: HeatmapLayout, style: HeatmapChartStyle): void {
  const { gridStrokeWidth, gridDash } = style.metrics ?? defaultChartMetrics;
  if (!gridStrokeWidth) return;
  const line: LineOptions = { color: style.gridColor, strokeWidth: gridStrokeWidth, dash: gridDash };
  for (let index = Math.max(1, Math.ceil(layout.window.x.min)); index < layout.window.x.max; index += 1) {
    const x = snapPlotCoordinate(layout.xPixel(index), gridStrokeWidth);
    context.drawLine(x, layout.top, x, layout.bottom, line);
  }
  for (let index = Math.max(1, Math.ceil(layout.window.y.min)); index < layout.window.y.max; index += 1) {
    const y = snapPlotCoordinate(layout.yPixel(index), gridStrokeWidth);
    context.drawLine(layout.left, y, layout.right, y, line);
  }
}
