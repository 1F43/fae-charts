/** Provides cartesian view domains, cartesian layout, and erase badge ticks for cartesian axes. */

import {
  calendarTicks, canvasColors, presentationOf, defaultChartMetrics, axisBadgeSpacing, maskAxisTicks, drawAxisBadge,
  type BadgeBounds, type RenderContext, numericTickFormatter, NumericScale, resolveNumericDomain,
  formatChartValue, snapPlotCoordinate, drawPaneAxis, drawPaneFrame, drawPaneTicks,
} from '@fae-suite/charts-core';
import { isValueValidForScale, summaryValues, type PreparedCartesianSeries } from './CartesianData.js';
import type { CartesianChartOptions, CartesianChartStyle } from './CartesianTypes.js';

export type CartesianViewDomains = Partial<Record<'x' | 'y' | 'yRight', { min: number; max: number }>>;
type AxisGutters = { left: number; right: number };

export interface CartesianLayout {
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  axisOnly?: boolean;
  xAxisPosition: 'top' | 'bottom';
  yAxisPosition: 'left' | 'right';
  xScale: NumericScale;
  yScale: NumericScale;
  yScaleRight: NumericScale | null;
  xTicks: readonly number[];
  yTicks: readonly number[];
  yTicksRight: readonly number[];
  tickLabels: BadgeBounds[];
  xFormat: (value: number) => string;
  yFormat: (value: number) => string;
  yFormatRight: (value: number) => string;
}

export function createCartesianLayout(
  options: CartesianChartOptions,
  series: readonly PreparedCartesianSeries[],
  style: CartesianChartStyle,
  viewDomains: CartesianViewDomains,
  context: RenderContext,
  width: number,
  height: number,
  align?: (left: number, right: number) => AxisGutters,
  minimumGutters?: AxisGutters,
): CartesianLayout {
  const xAxis = options.xAxis ?? {};
  const yAxis = options.yAxis ?? {};
  const yAxisRight = options.yAxisRight;
  const xType = xAxis.type ?? 'linear';
  const yType = yAxis.type ?? 'linear';
  const visibleSeries = series.filter((item) => item.visible !== false);
  const xDomain =
    viewDomains.x ??
    resolveNumericDomain(
      (function* () {
        for (const item of visibleSeries) yield* summaryValues(item.xSummary, xType);
      })(),
      xAxis,
    );
  const yDomain =
    viewDomains.y ??
    resolveNumericDomain(
      (function* () {
        for (const item of visibleSeries) if (item.yAxis !== 'right') {
          yield* summaryValues(item.ySummary, yType);
          if (item.type === 'bar' && item.xValues.length && yType === 'linear' && yAxis.includeZero !== false) yield 0;
        }
      })(),
      yAxis,
    );
  const rightSeries = visibleSeries.filter((item) => item.yAxis === 'right');
  const yDomainRight =
    viewDomains.yRight ??
    (yAxisRight
      ? resolveNumericDomain(
          (function* () {
            for (const item of rightSeries) {
              yield* summaryValues(item.ySummary, yAxisRight.type ?? 'linear');
              if (item.type === 'bar' && item.xValues.length && yAxisRight.type !== 'log' && yAxisRight.includeZero !== false) yield 0;
            }
          })(),
          yAxisRight,
        )
      : null);
  const xScale = new NumericScale(xType, xDomain);
  const yScale = new NumericScale(yType, yDomain);
  const yScaleRight = yAxisRight && yDomainRight ? new NumericScale(yAxisRight.type ?? 'linear', yDomainRight) : null;
  const p = presentationOf(style.metrics);
  const count = xAxis.targetTickCount ?? Math.max(3, Math.floor(width / Math.max(1, p.tickSpacingX)));
  const rows = Math.max(3, Math.floor(height / Math.max(1, p.tickSpacingY)));
  const xTicks = xAxis.time && xType === 'linear' ? calendarTicks(xDomain.min, xDomain.max, count) : xScale.ticks(count);
  const yTicks = yScale.ticks(yAxis.targetTickCount ?? rows);
  const yTicksRight = yScaleRight?.ticks(yAxisRight?.targetTickCount ?? rows) ?? [];
  const xFormat = xAxis.format ?? (xAxis.time
    ? new Intl.DateTimeFormat(options.locale, { timeZone: 'UTC', ...xAxis.time }).format
    : numericTickFormatter(xTicks, options.locale, options.maxDecimalPlaces));
  const yFormat = yAxis.format ?? numericTickFormatter(yTicks, options.locale, options.maxDecimalPlaces);
  const yFormatRight = yAxisRight?.format ?? numericTickFormatter(yTicksRight, options.locale, options.maxDecimalPlaces);
  const suppliedInsets = options.plotInsets;
  const showAxes = options.showAxes !== false;
  const primaryRight = yAxis.position === 'right' && !yAxisRight;
  const xAxisPosition = xAxis.position ?? 'bottom';
  let widestYLabel = 0;
  let widestRightYLabel = 0;
  const font = context.getFont(style.fontSize);
  for (const tick of yTicks)
    widestYLabel = Math.max(widestYLabel, context.measureText(yFormat(tick), style.fontSize, font));
  for (const tick of yTicksRight)
    widestRightYLabel = Math.max(widestRightYLabel, context.measureText(yFormatRight(tick), style.fontSize, font));
  const badges = axisBadgeSpacing(style.fontSize, style.metrics);
  const gap = (style.metrics ?? defaultChartMetrics).axisLabelGap;
  const badgeGutter = 2 * (badges.gap + badges.padding);
  const yGutter = options.showCrosshairLabels && options.crosshair?.yLabel !== false || options.markerLines?.some(marker => marker.axis === 'y' && marker.axisLabel);
  if (yGutter) {
    for (const scale of [yScale, yScaleRight]) {
      if (!scale) continue;
      const { min, max } = scale.getDomain();
      const format = (scale === yScale ? yAxis : yAxisRight)?.format ?? ((v: number) => formatChartValue(v, options.locale, options.maxDecimalPlaces));
      for (const sample of [min, max, min + (max - min) / 3, max - (max - min) / 3, min + (max - min) / 19]) {
        const size = context.measureText(format(sample), style.fontSize, font);
        if (scale === yScale) widestYLabel = Math.max(widestYLabel, size);
        else widestRightYLabel = Math.max(widestRightYLabel, size);
      }
    }
  }
  const defaultLeft = showAxes ? primaryRight || yAxis.labels === false && !yGutter ? gap : Math.max(p.plotMinAxisWidth, Math.ceil(Math.max(gap + p.plotPadding, yGutter ? badgeGutter : 0) + widestYLabel)) : 0;
  const hasTopAxisTitle = Boolean(yAxis.title || yAxisRight?.title);
  const defaultTop = showAxes
    ? Math.max(
        options.legend ? p.legendBand : p.plotTopPadding,
        options.legend
          ? hasTopAxisTitle
            ? style.fontSize * 2 + p.plotTopPadding
            : style.fontSize + p.plotPadding
          : style.fontSize + (hasTopAxisTitle ? p.axisTitleGap : p.labelGap),
      )
    : 0;
  const defaultRightInset = showAxes
    ? Math.max(p.plotEndPadding,
      primaryRight && (yAxis.labels !== false || yGutter) ? Math.ceil(Math.max(gap + p.labelGap, yGutter ? badgeGutter : 0) + widestYLabel)
        : yAxisRight ? Math.ceil(Math.max(gap + p.labelGap, yGutter ? badgeGutter : 0) + widestRightYLabel) : p.plotEndPadding)
    : 0;
  const textLineHeight = Math.ceil(style.fontSize * p.labelLineHeight);
  const xGutter = options.showCrosshairLabels && options.crosshair?.xLabel !== false || options.markerLines?.some(marker => marker.axis === 'x' && marker.axisLabel);
  const badgeBand = xGutter ? badges.height + badges.gap * 2 : 0;
  const timeBand = Math.max(badgeBand, xAxis.labels === false && !xAxis.title ? Math.max(p.labelGap, Math.ceil(textLineHeight / 2))
    : Math.max(p.plotMinAxisHeight, gap + (style.metrics ?? defaultChartMetrics).axisStrokeWidth + textLineHeight + (xAxis.title ? textLineHeight + p.axisTitleGap : 0)));
  const defaultBottomInset = showAxes ? xAxisPosition === 'bottom' ? timeBand : Math.max(gap, Math.ceil(textLineHeight / 2)) : 0;
  const retainedGutters = showAxes ? minimumGutters : undefined;
  const measuredLeft = Math.max(0, suppliedInsets?.left ?? Math.max(defaultLeft, retainedGutters?.left ?? 0));
  const measuredRight = Math.max(0, suppliedInsets?.right ?? Math.max(defaultRightInset, retainedGutters?.right ?? 0));
  const aligned = align?.(measuredLeft, measuredRight);
  const left = aligned?.left ?? measuredLeft;
  const axisOnly = !!aligned && showAxes && xAxis.labels !== false && height <= Math.max(timeBand, badges.height + 2 * badges.gap);
  const topInset = Math.max(0, suppliedInsets?.top ?? (showAxes && xAxisPosition === 'top' ? defaultTop + timeBand : defaultTop));
  const bottomEdge = height - Math.max(0, suppliedInsets?.bottom ?? defaultBottomInset);
  const top = aligned && xAxisPosition === 'bottom' ? Math.min(topInset, Math.max(0, bottomEdge - 1)) : topInset;
  const right = Math.max(left + 1, width - (aligned?.right ?? measuredRight));
  const bottom = Math.max(top + 1, bottomEdge);
  xScale.setRange(xAxis.reverse ? right : left, xAxis.reverse ? left : right);
  yScale.setRange(yAxis.reverse ? top : bottom, yAxis.reverse ? bottom : top);
  yScaleRight?.setRange(yAxisRight?.reverse ? top : bottom, yAxisRight?.reverse ? bottom : top);
  return {
    width,
    height,
    left,
    top,
    right,
    bottom,
    axisOnly,
    xAxisPosition,
    yAxisPosition: primaryRight ? 'right' : 'left',
    xScale,
    yScale,
    yScaleRight,
    xTicks: xAxis.reverse ? [...xTicks].reverse() : xTicks,
    yTicks: axisOnly ? [] : yAxis.reverse ? [...yTicks].reverse() : yTicks,
    yTicksRight: yAxisRight?.reverse ? [...yTicksRight].reverse() : yTicksRight,
    tickLabels: [],
    xFormat,
    yFormat,
    yFormatRight,
  };
}

export function eraseBadgeTicks(context: RenderContext, layout: CartesianLayout, style: CartesianChartStyle, bounds: BadgeBounds) {
  const fillColor = style.backgroundColor === 'transparent' ? canvasColors.background : style.backgroundColor;
  const { gap } = axisBadgeSpacing(style.fontSize, style.metrics);
  maskAxisTicks(context, layout.tickLabels, bounds, fillColor, gap);
}

export function drawCartesianAxes(
  options: CartesianChartOptions,
  style: CartesianChartStyle,
  context: RenderContext,
  layout: CartesianLayout,
): void {
  layout.tickLabels.length = 0;
  if (options.showAxes === false) return;
  const p = presentationOf(style.metrics);
  const primaryRight = layout.yAxisPosition === 'right';
  const { gridStrokeWidth, gridDash, axisLabelGap } = style.metrics ?? defaultChartMetrics;
  const showGrid = !layout.axisOnly && options.showGrid !== false && gridStrokeWidth > 0;
  const timeOnTop = layout.xAxisPosition === 'top';
  const timeEdge = timeOnTop ? layout.top : layout.bottom;
  const font = context.getFont(style.fontSize);
  const tickText = (label: string, x: number, y: number, align: 'left' | 'right' | 'center', baseline: 'top' | 'bottom' | 'middle', measured?: number) => {
    const width = measured ?? context.measureText(label, style.fontSize, font);
    const height = style.fontSize;
    const left = x - (align === 'center' ? width / 2 : align === 'right' ? width : 0);
    const top = y - (baseline === 'middle' ? height / 2 : baseline === 'bottom' ? height : 0);
    if (left < 0 || top < 0 || left + width > layout.width || top + height > layout.height) return;
    layout.tickLabels.push({ x: left, y: top, width, height });
    context.drawText(label, x, y, { color: style.textColor, fontSize: style.fontSize, align, baseline });
  };
  const axisStyle = { metrics: style.metrics, borderColor: style.axisColor };
  const ticks = { metrics: style.metrics, fontSize: style.fontSize, labelBounds: { top: 0, bottom: layout.height } };
  function paintYLabels(deduplicate: boolean): typeof tickText {
    const drawn = new Set<string>();
    return (label, x, y, align, baseline) => {
      if (deduplicate && drawn.has(label)) return;
      tickText(label, x, y, align, baseline);
      drawn.add(label);
    };
  }
  drawPaneTicks(context, layout, layout.width, layout.yTicks, {
    ...ticks, position: layout.yAxisPosition, grid: showGrid, gridColor: style.gridColor,
    labels: options.yAxis?.labels, format: layout.yFormat, coordinate: value => layout.yScale.toPixel(value),
    paintLabel: paintYLabels(!options.yAxis?.format),
  });
  let lastXLabelRight = Number.NEGATIVE_INFINITY;
  let lastXLabel: string | undefined;
  for (const value of layout.xTicks) {
    const x = layout.xScale.toPixel(value);
    if (showGrid)
      context.drawLine(snapPlotCoordinate(x, gridStrokeWidth), layout.top, snapPlotCoordinate(x, gridStrokeWidth), layout.bottom, {
        color: style.gridColor,
        strokeWidth: gridStrokeWidth,
        dash: gridDash,
        cap: 'butt',
      });
    if (options.xAxis?.labels === false) continue;
    const label = layout.xFormat(value);
    if (!options.xAxis?.format && !options.xAxis?.time && label === lastXLabel) continue;
    const labelWidth = context.measureText(label, style.fontSize, font);
    const labelLeft = Math.min(layout.width - p.labelGap - labelWidth, Math.max(p.labelGap, x - labelWidth / 2));
    const labelRight = x + labelWidth / 2;
    if (labelLeft < p.labelGap || labelLeft < lastXLabelRight + 2 * p.labelGap) continue;
    tickText(label, labelLeft + labelWidth / 2, timeEdge + (timeOnTop ? -axisLabelGap : axisLabelGap), 'center', timeOnTop ? 'bottom' : 'top', labelWidth);
    lastXLabelRight = labelRight;
    lastXLabel = label;
  }
  if (layout.axisOnly) return;
  const secondary = layout.yScaleRight;
  if (secondary) {
    drawPaneTicks(context, layout, layout.width, layout.yTicksRight, {
      ...ticks, position: 'right', grid: false, labels: options.yAxisRight?.labels,
      format: layout.yFormatRight, coordinate: value => secondary.toPixel(value),
      paintLabel: paintYLabels(!options.yAxisRight?.format),
    });
    drawPaneAxis(context, layout, layout.width, { ...axisStyle, position: 'right' });
  }
  drawPaneFrame(context, layout, layout.width, {
    vertical: { ...axisStyle, position: layout.yAxisPosition },
    horizontal: { ...axisStyle, position: layout.xAxisPosition },
  });
  if (options.yAxis?.title) {
    context.drawText(options.yAxis.title, primaryRight ? layout.right : layout.left, Math.max(p.axisTitleInset, layout.top - style.fontSize - p.labelGap), {
      color: style.textMutedColor,
      fontSize: style.fontSize,
      align: primaryRight ? 'right' : 'left',
      baseline: 'top',
    });
  }
  if (options.yAxisRight?.title) {
    context.drawText(options.yAxisRight.title, layout.right, Math.max(p.axisTitleInset, layout.top - style.fontSize - p.labelGap), {
      color: style.textMutedColor,
      fontSize: style.fontSize,
      align: 'right',
      baseline: 'top',
    });
  }
  if (options.xAxis?.title) {
    context.drawText(options.xAxis.title, (layout.left + layout.right) / 2, timeOnTop ? p.labelGap : layout.height - p.labelGap, {
      color: style.textMutedColor,
      fontSize: style.fontSize,
      align: 'center',
      baseline: timeOnTop ? 'top' : 'bottom',
    });
  }
}

export function drawCartesianMarkerLines(
  options: CartesianChartOptions,
  lastVisibleValue: (id: string, layout: CartesianLayout) => { value: number; color: string; scale: NumericScale } | undefined,
  style: CartesianChartStyle,
  context: RenderContext,
  layout: CartesianLayout,
  mode: 'lines' | 'plot-labels' | 'axis-badges',
  radius = 0,
  occupied: BadgeBounds[] = [],
): void {
  const metrics = style.metrics ?? defaultChartMetrics;
  const p = presentationOf(metrics);
  for (const spec of options.markerLines ?? []) {
    if (mode === 'plot-labels' && (spec.axisLabel || !spec.label)) continue;
    const last = 'lastVisibleOf' in spec ? lastVisibleValue(spec.lastVisibleOf, layout) : undefined;
    const marker = 'value' in spec ? spec : last && { ...spec, ...last };
    if (!marker) continue;
    const scale = marker.axis === 'x' ? layout.xScale : last?.scale ?? layout.yScale;
    let coordinate = scale.toPixel(marker.value);
    if (!Number.isFinite(coordinate)) continue;
    if (last) coordinate = Math.max(layout.top, Math.min(layout.bottom, coordinate));
    if (mode === 'lines') {
      const strokeWidth = marker.strokeWidth ?? metrics.axisStrokeWidth;
      const snapped = snapPlotCoordinate(coordinate, strokeWidth);
      const edge = last ? Math.max(layout.top + strokeWidth / 2, Math.min(layout.bottom - strokeWidth / 2, snapped)) : snapped;
      const stroke = { color: marker.color, strokeWidth, dash: marker.dash, lineStyle: marker.lineStyle, cap: 'butt' as const };
      if (strokeWidth > 0) {
        if (marker.axis === 'x') context.drawLine(edge, layout.top, edge, layout.bottom, stroke);
        else context.drawLine(layout.left, edge, layout.right, edge, stroke);
      }
      if (marker.arrow?.visible !== false && marker.arrow) {
        const size = Math.max(2, marker.arrow.size ?? p.markerArrowSize);
        const points =
          marker.axis === 'x'
            ? [
                { x: coordinate, y: layout.top },
                { x: coordinate - size / 2, y: layout.top + size },
                { x: coordinate + size / 2, y: layout.top + size },
              ]
            : [
                { x: layout.right, y: coordinate },
                { x: layout.right - size, y: coordinate - size / 2 },
                { x: layout.right - size, y: coordinate + size / 2 },
              ];
        context.drawPath(points, { fillColor: marker.color, closed: true });
      }
    } else if (mode === 'axis-badges' && marker.axisLabel) {
      const minimum = marker.axis === 'x' ? layout.left : layout.top;
      const maximum = marker.axis === 'x' ? layout.right : layout.bottom;
      if (coordinate < minimum || coordinate > maximum || options.showAxes === false) continue;
      const right = scale === layout.yScaleRight;
      const format = marker.axis === 'x' ? layout.xFormat : right ? layout.yFormatRight : layout.yFormat;
      const side = marker.axis === 'x' ? layout.xAxisPosition : right ? 'right' : layout.yAxisPosition;
      const badge = drawAxisBadge(context, layout, side, coordinate, marker.label ?? format(marker.value), style.fontSize, radius,
        marker.color, marker.labelColor ?? canvasColors.markerLabelText, occupied,
        { metrics, beforeDraw: (bounds) => eraseBadgeTicks(context, layout, style, bounds) });
      if (badge) occupied.push(badge);
    } else if (mode === 'plot-labels' && !marker.axisLabel && marker.label) {
      const x = marker.axis === 'x' ? coordinate + p.labelGap : layout.right - p.labelGap;
      const y = marker.axis === 'x' ? layout.top + p.labelGap : coordinate - p.labelGap;
      context.drawText(marker.label, x, y, {
        color: marker.labelColor ?? style.textMutedColor,
        fontSize: style.fontSize,
        align: marker.axis === 'x' ? 'left' : 'right',
        baseline: marker.axis === 'x' ? 'top' : 'bottom',
      });
    }
  }
}

export function drawCartesianPointLabels(
  options: CartesianChartOptions,
  style: CartesianChartStyle,
  context: RenderContext,
  layout: CartesianLayout,
): void {
  const labels = options.pointLabels;
  if (!labels?.length) return;
  const font = context.getFont(style.fontSize);
  const height = style.fontSize;
  const occupied: Array<{ left: number; top: number; right: number; bottom: number }> = [];
  for (const label of labels) {
    if (!label.text) continue;
    const yScale = label.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (!yScale || !isValueValidForScale(label.x, layout.xScale.type) || !isValueValidForScale(label.y, yScale.type))
      continue;
    const x = layout.xScale.toPixel(label.x);
    const y = yScale.toPixel(label.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < layout.left || x > layout.right || y < layout.top || y > layout.bottom) continue;
    const width = context.measureText(label.text, style.fontSize, font);
    const offset = Math.max(0, Number.isFinite(label.offset) ? Number(label.offset) : presentationOf(style.metrics).markerLabelGap);
    const position = label.position ?? 'above';
    const textX = position === 'left' ? x - offset : position === 'right' ? x + offset : x;
    const textY = position === 'above' ? y - offset : position === 'below' ? y + offset : y;
    const left = position === 'left' ? textX - width : position === 'right' ? textX : textX - width / 2;
    const top = position === 'above' ? textY - height : position === 'below' ? textY : textY - height / 2;
    const box = { left, top, right: left + width, bottom: top + height };
    if (
      label.overlap !== 'allow' &&
      occupied.some(
        (other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top,
      )
    )
      continue;
    occupied.push(box);
    context.drawText(label.text, textX, textY, {
      color: label.color ?? style.textColor,
      fontSize: style.fontSize,
      align: position === 'left' ? 'right' : position === 'right' ? 'left' : 'center',
      baseline: position === 'above' ? 'bottom' : position === 'below' ? 'top' : 'middle',
    });
  }
}
