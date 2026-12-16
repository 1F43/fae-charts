/** Provides default ramp resolution, min ramp resolution, and max ramp resolution for chart color scale. */

import { canvasColors } from '../theme/appearance.js';
import { requiredAt } from '../data/arrayAccess.js';
import { parseRenderColor, resolveRenderColor, type RenderRgba } from './colors.js';

export interface ChartColorScaleOptions {
  min: number;
  max: number;
  /** Ordered low-to-high colors. Colors remain host/theme supplied. */
  colors: readonly string[];
  /** Number of retained color entries. Higher values reduce visible banding. */
  resolution?: number;
}

const DEFAULT_RAMP_RESOLUTION = 256;
const MIN_RAMP_RESOLUTION = 2;
const MAX_RAMP_RESOLUTION = 1_024;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function interpolate(left: RenderRgba, right: RenderRgba, amount: number): string {
  const inverse = 1 - amount;
  const r = Math.round(left[0] * inverse + right[0] * amount);
  const g = Math.round(left[1] * inverse + right[1] * amount);
  const b = Math.round(left[2] * inverse + right[2] * amount);
  const a = left[3] * inverse + right[3] * amount;
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

export class ChartColorScale {
  private readonly min: number;
  private readonly span: number;
  private readonly ramp: readonly string[];

  public constructor(options: ChartColorScaleOptions, resolve: (color: string) => string = resolveRenderColor) {
    const suppliedMin = Number.isFinite(options.min) ? options.min : 0;
    const suppliedMax = Number.isFinite(options.max) ? options.max : suppliedMin + 1;
    this.min = Math.min(suppliedMin, suppliedMax);
    this.span = Math.max(Number.EPSILON, Math.max(suppliedMin, suppliedMax) - this.min);
    const supplied = options.colors.filter((color) => typeof color === 'string' && color.trim().length > 0);
    const fallback = supplied[0] ?? canvasColors.background;
    const colors = supplied.length >= 2 ? supplied : [fallback, fallback];
    const resolution = clamp(
      Math.round(options.resolution ?? DEFAULT_RAMP_RESOLUTION),
      MIN_RAMP_RESOLUTION,
      MAX_RAMP_RESOLUTION,
    );
    const resolved = colors.map(color => resolve(color));
    const parsed = resolved.map(parseRenderColor);
    this.ramp = Object.freeze(
      Array.from({ length: resolution }, (_, index) => {
        const normalized = index / (resolution - 1);
        const scaled = normalized * (parsed.length - 1);
        const leftIndex = Math.min(parsed.length - 2, Math.floor(scaled));
        return interpolate(requiredAt(parsed, leftIndex), requiredAt(parsed, leftIndex + 1), scaled - leftIndex);
      }),
    );
  }

  public color(value: number): string {
    const normalized = clamp((value - this.min) / this.span, 0, 1);
    return requiredAt(this.ramp, Math.round(normalized * (this.ramp.length - 1)));
  }
}
