/** Paints numeric heatmap cells from values and their color scale. */

import {
  type RenderContext, type RenderPaint, type ChartMetrics, renderColorWithAlpha, parseRenderColor, fitMarkRadius, markRadius,
  readChartAppearance, presentationOf, RenderColors,
} from '@fae-suite/charts-core';
import { HeatmapColorScale } from './HeatmapColorScale.js';
import { numericHeatmapColorBounds, numericHeatmapIntensity } from './NumericHeatmapColorMapping.js';
import { createHeatmapContrast } from './NumericHeatmapContrast.js';
import { smoothHeatmapPaints, type HeatmapPaintCell } from './NumericHeatmapSmoothing.js';
import type {
  NumericHeatmapCell,
  NumericHeatmapProjection,
  NumericHeatmapRenderResult,
  NumericHeatmapStyle,
} from './NumericHeatmapTypes.js';

const RAMP_SIZE = 256;
const EMPTY_RESULT: NumericHeatmapRenderResult = { drawnCells: 0, maximum: 0, colorMinimum: 0, colorMaximum: 0 };

function withOpacity(color: string, opacity: number): string {
  return renderColorWithAlpha(color, opacity, 'full');
}

type CellRect = { left: number; top: number; right: number; bottom: number };

function magnitude(cell: NumericHeatmapCell, style: NumericHeatmapStyle): number | null {
  const value = Math.abs(cell.value);
  if (!Number.isFinite(value) || (value === 0 && !style.showZero)) return null;
  if (value < (style.minimumValue ?? 0) || value > (style.maximumValue ?? Infinity)) return null;
  return value;
}

function project(cell: NumericHeatmapCell, projection: NumericHeatmapProjection, out: CellRect): boolean {
  if (![cell.xStart, cell.xEnd, cell.yStart, cell.yEnd].every(Number.isFinite)) return false;
  const x0 = projection.xToCoordinate(cell.xStart);
  const x1 = projection.xToCoordinate(cell.xEnd);
  const y0 = projection.yToCoordinate(cell.yStart);
  const y1 = projection.yToCoordinate(cell.yEnd);
  if (![x0, x1, y0, y1].every(Number.isFinite)) return false;
  const bounds = projection.bounds;
  out.left = Math.max(bounds.left, Math.min(x0, x1));
  out.right = Math.min(bounds.right, Math.max(x0, x1));
  out.top = Math.max(bounds.top, Math.min(y0, y1));
  out.bottom = Math.min(bounds.bottom, Math.max(y0, y1));
  return out.right > out.left && out.bottom > out.top;
}

/**
 * Continuous-domain heatmap painter for any RenderContext. It owns no data,
 * subscriptions, axes or frame scheduling, and never clears the host surface.
 * Cells may use irregular intervals and reversed axes; overlaps paint in input
 * order. The caller owns aggregation, retention and gaps (missing cells stay blank).
 */
export class NumericHeatmapRenderer {
  private metrics?: ChartMetrics;
  private colors?: RenderColors;
  private radius = 0;

  constructor(private readonly host?: HTMLElement) {
    this.refreshTheme();
  }

  refreshTheme() {
    if (!this.host) return;
    this.colors = new RenderColors(this.host.ownerDocument, this.host);
    this.metrics = readChartAppearance(this.host).metrics;
    this.radius = markRadius(this.host);
  }

  private opacity(style: NumericHeatmapStyle) {
    return Number.isFinite(style.opacity) ? Math.max(0, Math.min(1, style.opacity!)) : presentationOf(this.metrics).numericHeatmapOpacity;
  }

  private paletteKey = '';
  private positive: readonly string[] = [];
  private negative: readonly string[] = [];
  private ensureContrast: (color: string) => string = color => color;
  private readonly rect: CellRect = { left: 0, top: 0, right: 0, bottom: 0 };

  render(
    context: RenderContext,
    cells: readonly NumericHeatmapCell[],
    projection: NumericHeatmapProjection,
    style: NumericHeatmapStyle,
  ): NumericHeatmapRenderResult {
    const bounds = projection.bounds;
    if (![bounds.left, bounds.top, bounds.right, bounds.bottom].every(Number.isFinite)
      || bounds.right <= bounds.left || bounds.bottom <= bounds.top) return { ...EMPTY_RESULT };
    const opacity = this.opacity(style);
    if (opacity === 0 || cells.length === 0) return { ...EMPTY_RESULT };
    let maximum = 0;
    let minimum = Infinity;
    if (style.normalization === 'fixed') {
      if (!Number.isFinite(style.maximum) || style.maximum! <= 0) return { ...EMPTY_RESULT };
      maximum = style.maximum!;
      minimum = Number.isFinite(style.minimumValue) ? Math.max(0, style.minimumValue!) : 0;
    } else {
      for (const cell of cells) {
        const value = magnitude(cell, style);
        if (value !== null && project(cell, projection, this.rect)) {
          maximum = Math.max(maximum, value);
          minimum = Math.min(minimum, value);
        }
      }
      if (!Number.isFinite(minimum)) return { ...EMPTY_RESULT };
    }
    const colorBounds = numericHeatmapColorBounds(minimum, maximum, style);
    this.preparePalettes(style, opacity);
    const smoothing = style.smoothing === 'auto' || style.smoothing === 'manual';
    const paintCells: HeatmapPaintCell[] = [];
    const highlight = style.highlightColor ? this.ensureContrast(withOpacity(this.colors?.resolve(style.highlightColor) ?? style.highlightColor, opacity)) : undefined;
    const radius = style.radius ?? this.radius;
    const paint = (cell: CellRect, fillColor: RenderPaint) => {
      const width = cell.right - cell.left, height = cell.bottom - cell.top;
      if (radius > 0) context.drawRoundedRect(cell.left, cell.top, width, height, { fillColor, radius: fitMarkRadius(radius, width, height) });
      else context.drawRect(cell.left, cell.top, width, height, { fillColor, pixelSnap: false });
    };
    let drawnCells = 0;
    context.save();
    try {
      context.clipRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
      for (const cell of cells) {
        const value = magnitude(cell, style);
        if (value === null || !project(cell, projection, this.rect)) continue;
        const normalized = numericHeatmapIntensity(value, colorBounds.colorMinimum, colorBounds.colorMaximum, style);
        const palette = cell.value < 0 ? this.negative : this.positive;
        const fillColor = highlight && Number.isFinite(style.highlightAbove) && value >= style.highlightAbove!
          ? highlight : palette[Math.round(normalized * (RAMP_SIZE - 1))]!;
        if (smoothing) paintCells.push({ ...this.rect, sign: Math.sign(cell.value), color: fillColor });
        else paint(this.rect, fillColor);
        drawnCells += 1;
      }
      if (smoothing) {
        const paints = smoothHeatmapPaints(paintCells, style);
        for (const cell of paintCells) paint(cell, paints.get(cell) ?? cell.color);
      }
    } finally {
      context.restore();
    }
    return { drawnCells, maximum, ...colorBounds };
  }

  /** Releases this renderer's fixed-size LUTs; there are no retained data cells. */
  dispose(): void {
    this.paletteKey = '';
    this.positive = [];
    this.negative = [];
  }

  /** Exact unsmoothed fill at a cell's center, useful for host labels/legends. */
  colorForValue(value: number, result: NumericHeatmapRenderResult, style: NumericHeatmapStyle): string {
    const opacity = this.opacity(style);
    this.preparePalettes(style, opacity);
    if (!Number.isFinite(value)) return 'transparent';
    if (style.highlightColor && Number.isFinite(style.highlightAbove) && Math.abs(value) >= style.highlightAbove!)
      return this.ensureContrast(withOpacity(this.colors?.resolve(style.highlightColor) ?? style.highlightColor, opacity));
    const normalized = numericHeatmapIntensity(value, result.colorMinimum, result.colorMaximum, style);
    return (value < 0 ? this.negative : this.positive)[Math.round(normalized * (RAMP_SIZE - 1))]!;
  }

  private preparePalettes(style: NumericHeatmapStyle, opacity: number): void {
    // Resolving before keying makes theme-resource updates visible after the host
    // invalidates the shared color registry. Only two 256-entry LUTs are retained.
    const resolve = (colors: readonly string[]) => colors.slice(0, 64).map((color) => {
      const [r, g, b, a] = this.colors?.parse(color) ?? parseRenderColor(color);
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    });
    const positive = resolve(style.positiveColors);
    const negative = style.negativeColors ? resolve(style.negativeColors) : positive;
    const floor = style.lowLevelTransparency && Number.isFinite(style.lowLevelOpacity)
      ? Math.max(0, Math.min(1, style.lowLevelOpacity!)) : 0;
    const background = style.backgroundColor ? resolve([style.backgroundColor])[0] : undefined;
    const contrast = Number.isFinite(style.minimumContrastRatio) ? Math.max(1, Math.min(21, style.minimumContrastRatio!)) : 1;
    const key = JSON.stringify([positive, negative, opacity, style.lowLevelTransparency ?? false, floor, background, contrast]);
    if (key === this.paletteKey) return;
    this.ensureContrast = createHeatmapContrast(background, contrast);
    const ramp = (colors: string[]) => {
      const scale = new HeatmapColorScale({ min: 0, max: 1, colors: colors.length ? colors : ['transparent'], resolution: RAMP_SIZE });
      return Array.from({ length: RAMP_SIZE }, (_, index) =>
        this.ensureContrast(withOpacity(scale.color(index / (RAMP_SIZE - 1)), opacity * (style.lowLevelTransparency
          ? floor + (1 - floor) * index / (RAMP_SIZE - 1) : 1))));
    };
    this.positive = ramp(positive);
    this.negative = positive.join('|') === negative.join('|') ? this.positive : ramp(negative);
    this.paletteKey = key;
  }
}
