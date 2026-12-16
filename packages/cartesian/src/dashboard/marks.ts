/** Applies shared paint and corner styling to dashboard marks. */

import { placeChartTooltip, axisBadgeSpacing, presentationOf, percentage, defaultChartMetrics, defaultMarkRadius, fitMarkRadius, markPaint, type ChartMetrics } from '@fae-suite/charts-core';
import type { BarSeriesOption, CustomSeriesOption, DashboardOption } from './model.js';
import { resolveLayer } from './layerTheme.js';
import type { DashboardStyle } from './style.js';

type Rect = { x: number; y: number; width: number; height: number };

const identity = (value: string) => value;

export function customStyle(color: string, background: string, hovered: boolean, metrics?: ChartMetrics, weights?: readonly string[],
  resolve = identity) {
  const paint = markPaint(color, background, hovered, metrics, weights);
  return { fill: resolve(paint.fillColor), stroke: resolve(paint.strokeColor), lineWidth: paint.strokeWidth, lineJoin: 'round' as const };
}

export function roundedMark(bounds: Rect, color: string, payload?: Record<string, unknown>) {
  const radius = Number(payload?.markRadius ?? defaultMarkRadius);
  const background = String(payload?.markBackground ?? 'transparent');
  const metrics = payload?.markMetrics as ChartMetrics | undefined;
  const resolve = payload?.resolveColor as DashboardStyle['resolveColor'];
  const weights = payload?.markWeights as readonly string[] | undefined;
  return {
    type: 'rect' as const,
    shape: { ...bounds, r: fitMarkRadius(radius, bounds.width, bounds.height) },
    style: customStyle(color, background, false, metrics, weights, resolve),
    emphasis: { style: customStyle(color, background, true, metrics, weights, resolve) },
  };
}

function barStyle(color: string, style: DashboardStyle, hovered: boolean) {
  const resolve = style.resolveColor ?? identity;
  const paint = customStyle(resolve(color), style.background, hovered, style.metrics, style.markWeights, resolve);
  return { color: paint.fill, borderColor: paint.stroke, borderWidth: paint.lineWidth };
}

export function styleDashboardMarks(option: DashboardOption, style: DashboardStyle, reserveLabels = false,
  anchor?: (x: number, y: number) => { x: number; y: number } | undefined): DashboardOption {
  if (!option.series) return { ...option };
  const layers = Array.isArray(option.series) ? option.series : [option.series];
  const resolve = style.resolveColor ?? identity;
  const metrics = style.metrics ?? defaultChartMetrics;
  const p = presentationOf(metrics);
  const palette = (i: number) => style.palette[i % style.palette.length] ?? style.accent;
  function resolveItemColor<T>(item: T) {
    if (!item || typeof item !== 'object' || !('itemStyle' in item)) return item;
    const itemStyle = item.itemStyle;
    if (!itemStyle || typeof itemStyle !== 'object' || !('color' in itemStyle) || typeof itemStyle.color !== 'string') return item;
    const color = resolve(itemStyle.color);
    return color === itemStyle.color ? item : { ...item, itemStyle: { ...itemStyle, color } };
  }
  const series = layers.map((original, index) => {
    const layer = { ...resolveLayer(original, p) };
    if ('itemStyle' in layer && typeof layer.itemStyle?.color === 'string') {
      const color = resolve(layer.itemStyle.color);
      if (color !== layer.itemStyle.color) return styleLayer({ ...layer, itemStyle: { ...layer.itemStyle, color } } as typeof layer, index);
    }
    return styleLayer(layer, index);
  });
  function styleLayer(layer: typeof layers[number], index: number): typeof layer {
    if (layer.type === 'line' && layer.areaStyle) {
      const opacity = layer.id === 'band' ? p.bandOpacity : layer.stack ? p.stackedAreaOpacity : p.areaOpacity;
      return { ...layer, areaStyle: { ...layer.areaStyle, opacity: layer.areaStyle.opacity ?? opacity } };
    }
    if (layer.type === 'scatter') return { ...layer, symbolSize: layer.symbolSize ?? metrics.pointRadius * 2,
      itemStyle: { opacity: p.symbolOpacity, ...layer.itemStyle },
      emphasis: { ...layer.emphasis, itemStyle: { opacity: p.symbolHoverOpacity, ...layer.emphasis?.itemStyle } } };
    if (layer.type === 'radar' || layer.type === 'pie') {
      const data = layer.data?.map(resolveItemColor);
      return { ...layer, data, ...(layer.type === 'radar' && {
        symbolSize: layer.symbolSize ?? metrics.pointRadius * 2,
        lineStyle: { width: metrics.lineWidth, ...layer.lineStyle },
        areaStyle: { opacity: p.radarOpacity, ...layer.areaStyle },
      }) } as typeof layer;
    }
    if (layer.type === 'custom') {
      const custom = layer as CustomSeriesOption;
      const data = custom.itemPayload?.markAxis && Array.isArray(custom.data) ? custom.data.map(resolveItemColor) : custom.data;
      return { ...custom, data, itemPayload: { markRadius: style.markRadius, markBackground: style.background,
        resolveColor: resolve, markMetrics: metrics, markWeights: style.markWeights, ...custom.itemPayload } };
    }
    if (layer.type !== 'bar') return layer;
    const { color: customColor, ...itemStyle } = layer.itemStyle ?? {};
    const color = typeof customColor === 'string' ? customColor : palette(index);
    const normal = barStyle(color, style, false);
    const active = barStyle(color, style, true);
    const data = layer.large ? layer.data : layer.data?.map((item, i) => {
      if (!item || typeof item !== 'object' || !('itemStyle' in item)) return item;
      const { color: explicit, ...appearance } = item.itemStyle ?? {};
      const itemColor = explicit ?? (layer.colorBy === 'data' ? palette(i) : undefined);
      if (typeof itemColor !== 'string') return item;
      return { ...item, itemStyle: { ...barStyle(itemColor, style, false), ...appearance },
        emphasis: { ...item.emphasis, itemStyle: { ...barStyle(itemColor, style, true), ...item.emphasis?.itemStyle } } };
    });
    return {
      ...(layer.coordinateSystem === 'polar' ? { barWidth: percentage(p.polarBarWidth) }
        : layer.barWidth == null ? { barMaxWidth: p.barMaxWidth, barCategoryGap: percentage(1 - p.barWidthRatio) } : {}),
      ...layer, data,
      itemStyle: { ...normal, ...(customColor != null && typeof customColor !== 'string' ? { color: customColor } : {}),
        borderRadius: style.markRadius, ...itemStyle },
      emphasis: { ...layer.emphasis, itemStyle: { ...active, ...layer.emphasis?.itemStyle } },
    } satisfies BarSeriesOption;
  }
  const result = { ...option, series };
  const legend = option.legend && !Array.isArray(option.legend) && option.legend.show !== false ? option.legend : undefined;
  const { gap, height, padding } = axisBadgeSpacing(style.fontSize, metrics);
  const grid = option.grid && !Array.isArray(option.grid) && option.grid.outerBoundsMode === 'same';
  const xTop = !Array.isArray(option.xAxis) && option.xAxis?.position === 'top';
  const axisPadding = Math.max(p.plotPadding, height + 2 * gap - metrics.axisLabelGap - style.fontSize + 2 * metrics.axisStrokeWidth);
  const top = (grid && xTop ? axisPadding : p.plotPadding) + (legend && legend.bottom == null ? p.legendBand : 0);
  const bottom = (grid && !xTop ? axisPadding : p.plotPadding) + (legend?.bottom != null ? p.legendBand : 0);
  const yAxis = Array.isArray(option.yAxis) ? option.yAxis[0] : option.yAxis;
  const onRight = yAxis?.position === 'right';
  if (grid) {
    const precision = yAxis?.type === 'category' ? 0 : 2 * style.fontSize;
    const space = reserveLabels ? 2 * (padding + gap) + precision - metrics.axisLabelGap : 0;
    result.grid = { top, bottom, left: onRight ? p.plotPadding : Math.max(space, p.plotPadding),
      right: onRight ? Math.max(space, p.plotEndPadding) : p.plotEndPadding, ...option.grid };
  }
  if (option.tooltip && !Array.isArray(option.tooltip) && option.tooltip.position == null) {
    const offset = p.tooltipOffset + (option.tooltip.trigger === 'axis' ? style.fontSize : 0);
    const axisBand = grid ? metrics.axisLabelGap + style.fontSize : 0;
    result.tooltip = { ...option.tooltip, position: ([x, y], _data, _element, _rect, size) => {
      const [w, h] = size.contentSize, [width, viewHeight] = size.viewSize;
      const gutter = Math.max(gap, Math.min(width - w - gap, grid ? style.fontSize * p.tooltipAxisClearanceRatio : gap));
      const start = top + (xTop ? axisBand : 0);
      const end = viewHeight - bottom - (xTop ? 0 : axisBand);
      const point = grid && option.tooltip && !Array.isArray(option.tooltip) && option.tooltip.trigger === 'axis' ? anchor?.(x, y) : undefined;
      return placeChartTooltip(point?.x ?? x, point?.y ?? y, w, h, {
        left: onRight ? gap : gutter, right: width - (onRight ? gutter : gap),
        top: Math.max(gap, Math.min(viewHeight - h - gap, start)), bottom: end,
      }, offset, x, y);
    } };
  }
  if (option.polar && !Array.isArray(option.polar)) result.polar = { radius: percentage(p.polarRadius), ...option.polar };
  if (option.radar && !Array.isArray(option.radar)) result.radar = { radius: percentage(p.radarRadius), ...option.radar };
  return result;
}
