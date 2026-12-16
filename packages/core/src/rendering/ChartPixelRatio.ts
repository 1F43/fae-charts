/** Provides max chart surface pixels, chart pixel size, and CSS pixels for chart pixel ratio. */

// All chart layers share one physical resolution, capped by MAX_CHART_SURFACE_PIXELS.
export const CHART_PIXEL_RATIO = 2;
export const MAX_CHART_SURFACE_PIXELS = 8_000_000;

export function getChartPixelSize(cssWidth: number, cssHeight: number): { width: number; height: number; scale: number } {
  const width = Math.max(0, Number.isFinite(cssWidth) ? cssWidth : 0);
  const height = Math.max(0, Number.isFinite(cssHeight) ? cssHeight : 0);
  const cssPixels = Math.max(1, width * height);
  const scale = Math.min(CHART_PIXEL_RATIO, Math.sqrt(MAX_CHART_SURFACE_PIXELS / cssPixels));
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    scale,
  };
}
