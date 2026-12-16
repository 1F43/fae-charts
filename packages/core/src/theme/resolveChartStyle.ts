/** Resolves chart style. */

import {
  canvasColors, chartAppearanceKeys, seriesPalette, defaultMarkWeights, defaultSurfaceRadius, markRadius, pixelLength, readChartAppearance,
  type ChartMetrics,
} from './appearance.js';
import { RenderColors } from '../rendering/colors.js';

export interface ChartStyle {
  background: string;
  surface: string;
  text: string;
  muted: string;
  grid: string;
  border: string;
  accent: string;
  positive: string;
  negative: string;
  palette: readonly string[];
  fontFamily: string;
  fontSize: number;
  markRadius?: number;
  surfaceRadius?: number;
  tooltipRadius?: number;
  tooltipSurface?: string;
  tooltipBorder?: string;
  tooltipText?: string;
  metrics?: ChartMetrics;
  markWeights?: readonly string[];
  resolveColor?(color: string): string;
}

export const chartStyleKeys = {
  ...chartAppearanceKeys, tooltipSurface: '--chart-tooltip-background',
  background: '--chart-background', surface: '--chart-surface',
  text: '--chart-text', muted: '--chart-text-muted', grid: '--chart-grid',
  border: '--chart-border', accent: '--chart-accent', positive: '--chart-positive',
  negative: '--chart-negative', auxiliary: '--chart-auxiliary', warning: '--chart-warning',
  series6: '--chart-series-6', fontFamily: '--chart-font-family', fontSize: '--chart-font-size',
} as const;

export const seriesColors = { accent: canvasColors.accent, positive: canvasColors.positive, negative: canvasColors.negative } as const;

export function resolveChartStyle(host: HTMLElement, overrides: Partial<ChartStyle> = {}): ChartStyle {
  const css = host.ownerDocument.defaultView?.getComputedStyle(host);
  const token = (key: string, fallback: string) => css?.getPropertyValue(key).trim() || fallback;
  const value = (key: keyof typeof chartStyleKeys, fallback: string) => token(chartStyleKeys[key], fallback);
  const colors = new RenderColors(host.ownerDocument, host);
  const resolveColor = (color: string) => {
    const resolved = colors.resolve(color);
    if (!resolved.startsWith('color(srgb ')) return resolved;
    const [r, g, b, a] = colors.parse(resolved);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };
  const accent = resolveColor(overrides.accent ?? canvasColors.accent);
  const positive = resolveColor(overrides.positive ?? canvasColors.positive);
  const negative = resolveColor(overrides.negative ?? canvasColors.negative);
  const surface = resolveColor(overrides.surface ?? canvasColors.surface);
  const radius = pixelLength(host, token('--corner-radius', '0.5em'), defaultSurfaceRadius);
  const surfaceRadius = pixelLength(host, token('--card-radius', ''), radius);
  const appearance = readChartAppearance(host);
  const border = resolveColor(overrides.border ?? canvasColors.border);
  const foreground = resolveColor(overrides.text ?? canvasColors.text);
  return {
    ...appearance,
    surfaceRadius: pixelLength(host, value('surfaceRadius', ''), surfaceRadius),
    markRadius: markRadius(host, css),
    tooltipRadius: pixelLength(host, value('tooltipRadius', ''), radius),
    markWeights: Object.entries(defaultMarkWeights).map(([key, fallback]) => value(key as keyof typeof defaultMarkWeights, fallback)),
    ...overrides,
    accent, positive, negative, surface, border, text: foreground, resolveColor,
    background: resolveColor(overrides.background ?? canvasColors.background),
    muted: resolveColor(overrides.muted ?? canvasColors.textMuted),
    grid: resolveColor(overrides.grid ?? canvasColors.grid),
    tooltipSurface: resolveColor(overrides.tooltipSurface ?? `var(--chart-tooltip-background, var(--surface-elevated, ${surface}))`),
    tooltipBorder: resolveColor(overrides.tooltipBorder ?? `var(--chart-tooltip-border, ${border})`),
    tooltipText: resolveColor(overrides.tooltipText ?? `var(--chart-tooltip-text, ${foreground})`),
    palette: (overrides.palette ?? seriesPalette({ accent, positive, negative })).map(resolveColor),
  };
}
