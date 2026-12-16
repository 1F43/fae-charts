/** Provides numeric heatmap color mapping for heatmap. */

import type { NumericHeatmapStyle } from './NumericHeatmapTypes.js';

export function heatmapPercent(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value!)) / 100 : 0;
}

export function numericHeatmapColorBounds(minimum: number, maximum: number, style: NumericHeatmapStyle) {
  const span = Math.max(0, maximum - minimum);
  const lower = minimum + span * heatmapPercent(style.contrastPercent);
  // Crossing bounds intentionally produces a hard threshold at the lower bound.
  const upper = Math.max(lower, maximum - span * heatmapPercent(style.upperCutoffPercent));
  return { colorMinimum: lower, colorMaximum: upper };
}

export function numericHeatmapIntensity(value: number, lower: number, upper: number, style: NumericHeatmapStyle): number {
  const normalized = upper > lower
    ? Math.max(0, Math.min(1, (Math.abs(value) - lower) / (upper - lower)))
    : Math.abs(value) >= upper && Math.abs(value) > 0 ? 1 : 0;
  const gamma = style.powerScale?.enabled && Number.isFinite(style.powerScale.value) && style.powerScale.value > 0
    ? style.powerScale.value : 1;
  return normalized ** gamma;
}
