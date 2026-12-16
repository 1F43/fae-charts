/** Defines the drawing contract shared by chart rendering backends. */

import type { LineStyle } from './LineStyle.js';
export { LineStyle } from './LineStyle.js';

export type RenderBackendId = 'canvaskit' | 'canvas2d' | (string & {});

export type RenderSurfaceMode = 'none' | 'software' | 'webgl';

export interface RenderGradientStop {
  /** Normalized position along the gradient. Values are clamped to [0, 1]. */
  offset: number;
  color: string;
}

export interface RenderLinearGradient {
  kind: 'linear-gradient';
  /**
   * Gradient vector. Relative coordinates are resolved against the primitive's
   * bounds, matching chart-library object-bounding-box gradients. Absolute
   * coordinates are expressed in CSS pixels.
   */
  coordinates?: 'relative' | 'absolute';
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stops: readonly RenderGradientStop[];
}

export type RenderPaint = string | RenderLinearGradient;

/** Immutable pixels owned jointly by their producer and drawing context. Dispose
 * on source replacement; drawing returns false after either owner releases it. */
export interface RenderImageSnapshot {
  draw(x: number, y: number, width: number, height: number): boolean;
  dispose(): void;
}

export interface RoundedRectOptions {
  fillColor?: RenderPaint | null;
  strokeColor?: string | null;
  strokeWidth?: number;
  dash?: number[] | null;
  lineStyle?: LineStyle;
  radius?: number;
}

export interface LineOptions {
  color: string;
  strokeWidth?: number;
  dash?: number[] | null;
  lineStyle?: LineStyle;
  cap?: CanvasLineCap;
}

export interface RenderSymbol { x: number; y: number; radius: number }

export interface TextOptions {
  color: string;
  font?: unknown;
  fontSize?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  bold?: boolean;
  italic?: boolean;
}

export interface RectOptions {
  /** False preserves fractional geometry on backends that normally pixel-snap rectangles. */
  pixelSnap?: boolean;
  fillColor?: RenderPaint | null;
  strokeColor?: string | null;
  strokeWidth?: number;
  dash?: number[] | null;
  lineStyle?: LineStyle;
}

export interface CircleOptions {
  fillColor?: RenderPaint | null;
  strokeColor?: string | null;
  strokeWidth?: number;
  dash?: number[] | null;
  lineStyle?: LineStyle;
}

export interface PathOptions {
  /** Distance already traversed along a clipped dashed path, in CSS pixels. */
  dashOffset?: number;
  fillColor?: RenderPaint | null;
  strokeColor?: string | null;
  strokeWidth?: number;
  dash?: number[] | null;
  lineStyle?: LineStyle;
  cap?: CanvasLineCap;
  join?: CanvasLineJoin;
  closed?: boolean;
  /** Stable slot for backend-native geometry reuse. The coordinates are still
   * checked before a cached path is reused. */
  geometryKey?: string;
}

export interface VolumePass {
  data: readonly { intensity?: number }[];
  dimensions: readonly [number, number, number];
  range: readonly [number, number];
  lower: readonly [number, number, number];
  upper: readonly [number, number, number];
  matrix: Float32Array;
  threshold: number;
  opacity: number;
  samples: number;
  low: string;
  high: string;
}

/**
 * Backend-neutral primitive drawing contract.
 *
 * Charts, drawing tools, and retained draw-command adapters depend on
 * this interface only. Backend-specific objects must never escape through it.
 */
export interface RenderContext {
  drawVolume?(pass: VolumePass): boolean;
  batchLineStrokes?(draw: () => void): boolean;
  drawImage(source: CanvasImageSource, x: number, y: number, width: number, height: number, opacity?: number): void;
  /** Optional retained upload for repeatedly drawn, immutable raster content. */
  createImageSnapshot?(source: CanvasImageSource): RenderImageSnapshot | null;
  drawRoundedRect(x: number, y: number, width: number, height: number, options?: RoundedRectOptions): void;
  drawRect(x: number, y: number, width: number, height: number, options?: RectOptions): void;
  drawLine(x1: number, y1: number, x2: number, y2: number, options: LineOptions): void;
  drawText(text: string, x: number, y: number, options: TextOptions): void;
  drawCircle(cx: number, cy: number, radius: number, options?: CircleOptions): void;
  /** Optional same-style marker batch. Symbols must not overlap; preserves per-symbol alpha. */
  drawSymbols?(symbols: readonly RenderSymbol[], shape: 'cross' | 'circle', options: LineOptions): void;
  drawArc(
    left: number,
    top: number,
    width: number,
    height: number,
    startAngleRadians: number,
    endAngleRadians: number,
    options?: CircleOptions,
    useCenter?: boolean,
  ): void;
  drawPath(points: Array<{ x: number; y: number }>, options?: PathOptions): void;
  setOpacity?(opacity: number): void;
  save(): void;
  restore(): void;
  clipRect(x: number, y: number, width: number, height: number): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(degrees: number): void;
  clear(color: string): void;
  getFont(fontSize: number, fontWeight?: number): unknown;
  measureText(text: string, fontSize: number, font?: unknown, weight?: number): number;
  invalidateColorCache(): void;
  beginGeometryCacheScope?(key: string): void;
  endGeometryCacheScope?(): void;
  retainGeometryCacheScopes?(keys: readonly string[]): void;
}

export type RenderDrawCallback = (renderContext: RenderContext) => void;

export type RenderSurfaceOptions = {
  /** Opt-in low-latency mode; defaults to false because Chromium can expose
   * desynchronized transparent surfaces as black during compositing. */
  desynchronized?: boolean;
};

/** Owns a browser canvas surface while exposing only RenderContext to users. */
export interface RenderSurfaceContext extends RenderContext {
  readonly backendId: RenderBackendId;
  readonly surfaceMode: RenderSurfaceMode;
  attachCanvas(canvas: HTMLCanvasElement | null): void;
  render(width: number, height: number, draw: RenderDrawCallback): boolean;
  /** Release only the pixel backing store; the context remains reusable. */
  releaseSurface(): void;
  dispose(): void;
}

export interface RenderContextFactory {
  readonly id: RenderBackendId;
  create(options?: RenderSurfaceOptions): Promise<RenderSurfaceContext>;
}
