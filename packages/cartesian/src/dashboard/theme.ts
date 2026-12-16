/** Resolves theme values used across dashboard chart builders. */

import { presentationOf, defaultChartMetrics, defaultMarkRadius, defaultSurfaceRadius } from '@fae-suite/charts-core';
import type { DashboardStyle } from './style.js';

export function dashboardTheme(style: DashboardStyle) {
  const radius = style.markRadius ?? defaultMarkRadius;
  const metrics = style.metrics ?? defaultChartMetrics;
  const p = presentationOf(metrics);
  const gridLine = { color: style.grid, width: metrics.gridStrokeWidth, type: metrics.gridDash.length ? metrics.gridDash : 'solid' };
  const axis = {
    axisLine: { show: metrics.axisStrokeWidth > 0, lineStyle: { color: style.border, width: metrics.axisStrokeWidth } },
    axisTick: { show: false }, axisLabel: { fontSize: style.fontSize, color: style.muted, hideOverlap: true, margin: metrics.axisLabelGap },
    splitLine: { show: metrics.gridStrokeWidth > 0, lineStyle: gridLine }, nameTextStyle: { fontSize: style.fontSize, color: style.muted },
  };
  return {
    animation: Boolean(p.animationDuration || p.animationUpdateDuration),
    animationDuration: p.animationDuration, animationDurationUpdate: p.animationUpdateDuration,
    color: [...style.palette], backgroundColor: style.background,
    textStyle: { color: style.text, fontFamily: style.fontFamily, fontSize: style.fontSize },
    valueAxis: axis, categoryAxis: axis, logAxis: axis, timeAxis: axis,
    angleAxis: axis, radiusAxis: axis, bar: { itemStyle: { borderRadius: radius } },
    custom: { itemPayload: { markRadius: radius } },
    line: { lineStyle: { cap: 'round', join: 'round', width: metrics.lineWidth } },
    pie: { itemStyle: { borderRadius: radius }, label: { color: style.text } },
    radar: { axisName: { color: style.muted }, axisLine: axis.axisLine,
      splitLine: { show: metrics.gridStrokeWidth > 0, lineStyle: gridLine }, splitArea: { show: false } },
    legend: { textStyle: { color: style.text }, inactiveColor: style.muted, icon: 'roundRect', itemWidth: metrics.legendSwatchSize, itemHeight: metrics.legendSwatchSize, itemGap: metrics.legendGap },
    tooltip: { className: 'chart-tooltip', confine: true, transitionDuration: 0, hideDelay: 0, backgroundColor: style.tooltipSurface ?? style.surface, borderColor: style.tooltipBorder ?? style.border,
      borderRadius: style.tooltipRadius ?? defaultSurfaceRadius,
      extraCssText: 'box-shadow:var(--chart-tooltip-shadow,var(--shadow-medium,none))', textStyle: { color: style.tooltipText ?? style.text } },
  };
}
