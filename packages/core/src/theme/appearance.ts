/** Applies docking appearance options to the workspace surface. */

import { chartMotionScale } from './motion.js';
export const radiusKeys = {
  surfaceRadius: '--chart-surface-radius',
  markRadius: '--chart-mark-radius',
  tooltipRadius: '--chart-tooltip-radius',
  axisLabelRadius: '--chart-axis-label-radius',
  gestureRadius: '--chart-gesture-radius',
} as const;

export const defaultMarkRadius = 3;
export const defaultSurfaceRadius = 8;
export const chartGridDash = [2, 2];
export const surfaceCorners = 'var(--chart-surface-radius, var(--corner-radius, var(--card-radius, 0.5em)))';

export function pixelLength(host: HTMLElement, value: string, fallback: number): number {
  if (!value) return fallback;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:px)?$/i.test(value)) return Math.max(0, parseFloat(value));
  const view = host.ownerDocument.defaultView;
  if (!view || !view.CSS?.supports('border-top-left-radius', value) || value.includes('%')) return fallback;
  const probe = host.ownerDocument.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  probe.style.borderTopLeftRadius = value;
  host.append(probe);
  try {
    const resolved = view.getComputedStyle(probe).borderTopLeftRadius;
    return resolved.endsWith('px') ? Math.max(0, parseFloat(resolved)) : fallback;
  } finally { probe.remove(); }
}

export function markRadius(host: HTMLElement, css = host.ownerDocument.defaultView?.getComputedStyle(host)): number {
  const explicit = css?.getPropertyValue(radiusKeys.markRadius).trim();
  if (explicit) return pixelLength(host, explicit, defaultMarkRadius);
  const control = css?.getPropertyValue('--corner-radius').trim() || css?.getPropertyValue('--ui-control-radius').trim() || '';
  return pixelLength(host, control, defaultMarkRadius);
}

export function axisLabelRadius(host: HTMLElement, fallback = markRadius(host)): number {
  const value = host.ownerDocument.defaultView?.getComputedStyle(host).getPropertyValue(radiusKeys.axisLabelRadius).trim() ?? '';
  return pixelLength(host, value, fallback);
}

export function readGestureAppearance(host: HTMLElement) {
  const css = host.ownerDocument.defaultView?.getComputedStyle(host);
  const length = (name: string, fallback: number) => pixelLength(host, css?.getPropertyValue(name).trim() ?? '', fallback);
  const corners = [radiusKeys.gestureRadius, '--corner-radius', '--ui-control-radius', radiusKeys.markRadius]
    .map(key => css?.getPropertyValue(key).trim()).find(Boolean);
  return {
    radius: pixelLength(host, corners ?? '', defaultMarkRadius),
    strokeWidth: length(chartAppearanceKeys.gestureStrokeWidth, length(chartAppearanceKeys.axisStrokeWidth, length('--border-width', defaultChartMetrics.axisStrokeWidth))),
    ringRadius: length(chartAppearanceKeys.pointRadius, defaultChartMetrics.pointRadius),
    ringWidth: length(chartAppearanceKeys.markStrokeWidth, defaultChartMetrics.markStrokeWidth),
  };
}

export const canvasColors = {
  background: 'var(--chart-background, var(--surface-primary, Canvas))',
  surface: 'var(--chart-surface, var(--surface-secondary, Canvas))',
  grid: 'var(--chart-grid, var(--border-color, GrayText))',
  border: 'var(--chart-border, var(--border-color, GrayText))',
  text: 'var(--chart-text, var(--text-primary, CanvasText))',
  textMuted: 'var(--chart-text-muted, var(--text-secondary, GrayText))',
  accent: 'var(--chart-accent, var(--accent-color, Highlight))',
  positive: 'var(--chart-positive, var(--success-color, LinkText))',
  negative: 'var(--chart-negative, var(--danger-color, Mark))',
  warning: 'var(--chart-warning, var(--warning-color, Mark))',
  auxiliary: 'var(--chart-auxiliary, var(--info-color, VisitedText))',
  markerLabelText: 'var(--chart-marker-label-text, var(--text-on-accent, HighlightText))',
  series6: 'var(--chart-series-6, var(--text-secondary, GrayText))',
} as const;

export function seriesPalette(roles: { accent: string; positive: string; negative: string } = canvasColors) {
  return [roles.accent, roles.positive, canvasColors.auxiliary, canvasColors.warning, roles.negative, canvasColors.series6];
}

export const defaultSeriesPalette = Object.freeze(seriesPalette());

export const defaultCanvasStyle = Object.freeze({
  backgroundColor: 'transparent', gridColor: canvasColors.grid, axisColor: canvasColors.border,
  textColor: canvasColors.text, textMutedColor: canvasColors.textMuted, fontSize: 11,
});

export const defaultMarkWeights = { markFill: '80%', markHoverFill: '14%', markStroke: '92%' } as const;
export const volumeWeights = ['var(--chart-volume-fill, 38%)', 'var(--chart-volume-hover-fill, 14%)', 'var(--chart-volume-stroke, 52%)'] as const;

export const crosshairColors = {
  line: `var(--chart-crosshair-line-color, var(--chart-crosshair-color, color-mix(in srgb, ${canvasColors.accent} 50%, ${canvasColors.text})))`,
  background: `var(--chart-crosshair-label-background, ${canvasColors.surface})`,
  text: `var(--chart-crosshair-label-text, ${canvasColors.text})`,
};

const lengths = {
  plotPadding: 14, plotEndPadding: 18, tooltipOffset: 12, plotTopPadding: 18, plotMinAxisWidth: 28, plotMinAxisHeight: 24,
  axisTitleGap: 10, axisTitleInset: 2, labelGap: 4, legendInset: 4, legendBand: 30,
  tickSpacingX: 100, tickSpacingY: 60, gaugeTrackWidth: 9, gaugeNeedleWidth: 3.5, sankeyNodeGap: 16,
  sliceInset: 6, markerArrowSize: 8, markerLabelGap: 6, pointHoverGrowth: 1, candleMaxWidth: 12,
  barMaxWidth: 64, boxMaxWidth: 48, bubbleMaxRadius: 22, heatmapPadding: 22,
  spatialArrowSize: 8, spatialPadding: 12, spatialHitRadius: 12, spatialHitTieTolerance: 0.5,
  spatialSurfaceStrokeWidth: 0.5, sliceLabelLength: 10, sliceLabelEndLength: 8, sliceHoverGrowth: 4,
  sankeyNodeWidth: 20, mapScaleWidth: 140, mapScaleHeight: 20,
};
const fractions = {
  spatialMeshOpacity: 0.34, spatialVolumeOpacity: 0.32, spatialColumnShade: 0.25, spatialColumnHighlight: 0.22, spatialVectorHeadRatio: 0.5,
  numericHeatmapOpacity: 1, navigatorInset: 0.1, areaOpacity: 0.24, stackedAreaOpacity: 0.44, bandOpacity: 0.38, radarOpacity: 0.16,
  symbolOpacity: 0.72, symbolHoverOpacity: 1, flowOpacity: 0.38, flowHoverOpacity: 0.72,
  hierarchyFill: 0.64, hierarchyChildFill: 0.5,
  barGroupGapRatio: 0.1, barWidthRatio: 0.68, candleWidthRatio: 0.7, volumeHeight: 0.2, volumeHeadroom: 0.15,
  boxWidthRatio: 0.52, boxCapRatio: 0.55, violinMedianRatio: 0.3, intervalWidthRatio: 0.58, errorCapRatio: 0.65, violinWidthRatio: 0.8,
  pieRadius: 0.78, doughnutOpening: 0.48, polarRadius: 0.68, polarBarWidth: 0.98, radarRadius: 0.6,
  gaugeRadius: 0.79, gaugeCenterY: 0.57, gaugeNeedleLength: 0.54, gaugeTitleOffset: 0.42, gaugeValueOffset: 0.62,
  sunburstOpening: 0.18, sunburstRadius: 0.88, treemapInset: 0.04, treemapBreadcrumbSpace: 0.13,
  flowInset: 0.08, flowBlockInset: 0.1, flowLabelSpace: 0.19, funnelLabelSpace: 0.26, funnelTopSpace: 0.24,
  mapInset: 0.03, mapSize: 0.88, mapScaleSpace: 0.2,
};
const ratios = {
  areaHoverBrightness: 1.1, labelLineHeight: 1.35, badgeGapRatio: 0.3, badgePaddingRatio: 0.4, badgeHeightRatio: 1.55, tooltipAxisClearanceRatio: 9.5, flowLabelWidthRatio: 0.64,
  spatialRaySteps: 96, spatialVoxelRadius: 0.88, gaugeValueScale: 1.5, sliceGapAngle: 1, sunburstLabelAngle: 15, spatialPointHoverScale: 1.5, spatialCameraDistance: 4.6, spatialGridDivisions: 5,
};
const durations = { animationDuration: 260, animationUpdateDuration: 150 };
export const defaultChartPresentation = { ...lengths, ...fractions, ...ratios, ...durations };
export type ChartPresentation = Omit<typeof defaultChartPresentation, 'spatialHitTieTolerance'> & {
  spatialHitTieTolerance?: number;
};
const presentationNames = Object.keys(defaultChartPresentation) as (keyof ChartPresentation)[];
export const chartPresentationKeys = Object.fromEntries(presentationNames.map(name =>
  [name, '--chart-' + name.replace(/[A-Z]/g, c => '-' + c.toLowerCase())])) as Readonly<Record<keyof ChartPresentation, string>>;

export function presentationOf(metrics?: ChartMetrics): ChartPresentation {
  return metrics?.presentation ?? defaultChartPresentation;
}

export function percentage(fraction: number) {
  return Number((fraction * 100).toFixed(5)) + '%';
}

function readPresentation(host: HTMLElement, token: (key: string) => string, scale: number): ChartPresentation {
  const result = { ...defaultChartPresentation };
  for (const key of presentationNames) {
    const raw = token(chartPresentationKeys[key]);
    if (!raw) continue;
    if (key in lengths) {
      result[key] = pixelLength(host, raw, result[key]);
      continue;
    }
    const duration = key in durations;
    const percent = !duration && raw.endsWith('%');
    const value = Number(duration ? raw.replace(/m?s$/, '') : percent ? raw.slice(0, -1) : raw)
      * (percent ? 0.01 : duration && raw.endsWith('s') && !raw.endsWith('ms') ? 1000 : 1);
    if (Number.isFinite(value) && value >= 0) result[key] = key in fractions ? Math.min(1, value) : value;
  }
  result.animationDuration *= scale;
  result.animationUpdateDuration *= scale;
  return result;
}

export const chartAppearanceKeys = {
  ...chartPresentationKeys,
  ...radiusKeys,
  comparisonDash: '--chart-comparison-dash', markerDash: '--chart-marker-dash',
  crosshairColor: '--chart-crosshair-color', crosshairLineColor: '--chart-crosshair-line-color',
  crosshairLabelText: '--chart-crosshair-label-text',
  crosshairLabelBackground: '--chart-crosshair-label-background', markerLabelText: '--chart-marker-label-text',
  spatialAxis: '--chart-spatial-axis', spatialGrid: '--chart-spatial-grid',
  spatialTickText: '--chart-spatial-tick-text', spatialAxisTitle: '--chart-spatial-axis-title',
  spatialPointHover: '--chart-spatial-point-hover', heatmapCellBorder: '--chart-heatmap-cell-border',
  heatmapSelection: '--chart-heatmap-selection',
  spatialSurfaceLow: '--chart-spatial-surface-low', spatialSurfaceHigh: '--chart-spatial-surface-high',
  spatialSurfaceEdge: '--chart-spatial-surface-edge',
  spatialVolumeLow: '--chart-spatial-volume-low', spatialVolumeHigh: '--chart-spatial-volume-high',
  spatialColumn: '--chart-spatial-column', spatialVector: '--chart-spatial-vector',
  volumeFill: '--chart-volume-fill', volumeHoverFill: '--chart-volume-hover-fill', volumeStroke: '--chart-volume-stroke',
  gestureStrokeWidth: '--chart-gesture-stroke-width', gestureFill: '--chart-gesture-fill',
  gestureStroke: '--chart-gesture-stroke', selectionRing: '--chart-selection-ring',
  navigatorLine: '--chart-navigator-line', navigatorWindow: '--chart-navigator-window', navigatorHeight: '--chart-navigator-height',
  fontSize: '--chart-font-size', fontFamily: '--chart-font-family',
  gridStrokeWidth: '--chart-grid-stroke-width', gridDash: '--chart-grid-dash',
  axisStrokeWidth: '--chart-axis-stroke-width', axisLabelGap: '--chart-axis-label-gap',
  crosshairStrokeWidth: '--chart-crosshair-stroke-width', crosshairDash: '--chart-crosshair-dash',
  markStrokeWidth: '--chart-mark-stroke-width', markHoverStrokeWidth: '--chart-mark-hover-stroke-width',
  markFill: '--chart-mark-fill', markHoverFill: '--chart-mark-hover-fill', markStroke: '--chart-mark-stroke',
  lineWidth: '--chart-line-width', pointRadius: '--chart-point-radius',
  heatmapCellGap: '--chart-heatmap-cell-gap', heatmapCellBorderWidth: '--chart-heatmap-cell-border-width',
  legendGap: '--chart-legend-gap', legendSwatchSize: '--chart-legend-swatch-size',
  tooltipPadding: '--chart-tooltip-padding', tooltipBorder: '--chart-tooltip-border',
  tooltipText: '--chart-tooltip-text', tooltipTextMuted: '--chart-tooltip-text-muted', tooltipShadow: '--chart-tooltip-shadow',
  tooltipRowGap: '--chart-tooltip-row-gap', tooltipContentGap: '--chart-tooltip-content-gap',
  tooltipFontFamily: '--chart-tooltip-font-family', tooltipFontSize: '--chart-tooltip-font-size',
  tooltipLineHeight: '--chart-tooltip-line-height', tooltipMinWidth: '--chart-tooltip-min-width', tooltipMaxWidth: '--chart-tooltip-max-width',
  tooltipTitleWeight: '--chart-tooltip-title-weight', tooltipValueWeight: '--chart-tooltip-value-weight',
  tooltipZIndex: '--chart-tooltip-z-index', tooltipBorderWidth: '--chart-tooltip-border-width',
  legendEdgeGap: '--chart-legend-edge-gap', legendItemGap: '--chart-legend-item-gap', legendItemPadding: '--chart-legend-item-padding',
  legendSwatchRadius: '--chart-legend-swatch-radius', legendMuted: '--chart-legend-muted', legendHoverText: '--chart-legend-hover-text',
  legendDuration: '--chart-legend-duration', legendDisabledOpacity: '--chart-legend-disabled-opacity',
  legendInactiveSwatchOpacity: '--chart-legend-inactive-swatch-opacity', legendPressedOpacity: '--chart-legend-pressed-opacity',
  focusWidth: '--chart-focus-width', focusColor: '--chart-focus-color',
  navigatorHandle: '--chart-navigator-handle', navigatorGrip: '--chart-navigator-grip',
  navigatorHandleWidth: '--chart-navigator-handle-width', navigatorHandleHeight: '--chart-navigator-handle-height',
  navigatorHandleRadius: '--chart-navigator-handle-radius', navigatorHitWidth: '--chart-navigator-hit-width',
  navigatorGripWidth: '--chart-navigator-grip-width', navigatorGripHeight: '--chart-navigator-grip-height',
  navigatorHoverBrightness: '--chart-navigator-hover-brightness',
  navigatorGap: '--chart-navigator-gap', navigatorPadding: '--chart-navigator-padding',
} as const;

const defaultReferenceDash = [2, 4];

export const defaultChartMetrics = {
  gridStrokeWidth: 1, gridDash: chartGridDash,
  axisStrokeWidth: 1, axisLabelGap: 7,
  crosshairStrokeWidth: 1, crosshairDash: [4, 2],
  markStrokeWidth: 1.5, markHoverStrokeWidth: 2,
  lineWidth: 2, pointRadius: 3.5, heatmapCellGap: 0, heatmapCellBorderWidth: 1,
  legendGap: 16, legendSwatchSize: 9,
};

export type ChartMetrics = typeof defaultChartMetrics & {
  presentation?: ChartPresentation;
  comparisonDash?: number[];
  markerDash?: number[];
  referenceDash?: number[];
};

export function referenceDashOf(metrics: ChartMetrics): number[] {
  return metrics.referenceDash ?? defaultReferenceDash;
}

const sharedMetrics: Partial<Record<keyof typeof defaultChartMetrics, string>> = {
  gridStrokeWidth: '--border-width',
  axisStrokeWidth: '--border-width',
  crosshairStrokeWidth: '--border-width',
  heatmapCellBorderWidth: '--border-width',
  lineWidth: '--indicator-width',
  markHoverStrokeWidth: '--indicator-width',
};

export function readChartAppearance(host: HTMLElement) {
  const css = host.ownerDocument.defaultView?.getComputedStyle(host);
  const token = (key: string) => css?.getPropertyValue(key).trim() ?? '';
  const metrics: ChartMetrics = { ...defaultChartMetrics };
  const dash = (name: string) => {
    const value = token(name);
    if (value === 'none') return [];
    const pattern = value.split(/[,\s]+/).filter(Boolean).map(length => pixelLength(host, length, NaN));
    return pattern.length && pattern.every(Number.isFinite) ? pattern : undefined;
  };
  const crosshairDash = dash(chartAppearanceKeys.crosshairDash);
  for (const key of Object.keys(defaultChartMetrics) as (keyof typeof defaultChartMetrics)[]) {
    if (key === 'gridDash') metrics.gridDash = dash(chartAppearanceKeys.gridDash) ?? metrics.gridDash;
    else if (key === 'crosshairDash') metrics.crosshairDash = crosshairDash ?? metrics.crosshairDash;
    else {
      const shared = sharedMetrics[key];
      metrics[key] = pixelLength(host, token(chartAppearanceKeys[key]) || (shared && token(shared)) || '', metrics[key]);
    }
  }
  metrics.comparisonDash = dash(chartAppearanceKeys.comparisonDash) ?? [5, 4];
  metrics.referenceDash = crosshairDash ?? defaultReferenceDash;
  metrics.markerDash = dash(chartAppearanceKeys.markerDash) ?? metrics.referenceDash;
  metrics.presentation = readPresentation(host, token, chartMotionScale(host.ownerDocument.defaultView, css, host));
  return {
    metrics,
    backgroundColor: token('--chart-background') || defaultCanvasStyle.backgroundColor,
    fontSize: pixelLength(host, token(chartAppearanceKeys.fontSize) || token('--font-size'), parseFloat(css?.fontSize ?? '') || defaultCanvasStyle.fontSize),
    fontFamily: token(chartAppearanceKeys.fontFamily) || token('--font-family-base') || css?.fontFamily || 'system-ui',
  };
}

const markWeights = Object.entries(defaultMarkWeights).map(([key, fallback]) =>
  'var(' + chartAppearanceKeys[key as keyof typeof defaultMarkWeights] + ', ' + fallback + ')');

export function markPaint(color: string, background: string, hovered: boolean, metrics = defaultChartMetrics, weights?: readonly string[]) {
  const [normal, hover, outline] = weights ?? markWeights;
  const mix = (amount: string | undefined) => `color-mix(in srgb, ${color} ${amount}, ${background})`;
  return {
    fillColor: mix(hovered ? hover : normal),
    strokeColor: hovered ? color : mix(outline),
    strokeWidth: hovered ? metrics.markHoverStrokeWidth : metrics.markStrokeWidth,
  };
}

export function fitMarkRadius(radius: number, width: number, height: number) {
  return Math.max(0, Math.min(radius, width / 2, height / 2));
}
