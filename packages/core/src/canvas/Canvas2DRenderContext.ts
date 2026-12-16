/** Connects chart theme keys, chart pixel ratio, and colors for canvas2 d render context. */

import type {
  CircleOptions, LineOptions, PathOptions, RectOptions, RenderDrawCallback, RenderSurfaceContext,
  RoundedRectOptions, TextOptions,
} from '../rendering/RenderContext.js';
import { CHART_FONT_FAMILY_RESOURCE } from '../theme/ChartThemeKeys.js';
import { getChartPixelSize } from '../rendering/ChartPixelRatio.js';
import { RenderColors } from '../rendering/colors.js';
import { requiredAt } from '../data/arrayAccess.js';
import { resolveStrokeCap, resolveStrokePattern } from '../rendering/LineStyle.js';
import { Canvas2DPaintState, type Canvas2DFont } from './drawState.js';
import { GpuStrokes } from './GpuStrokes.js';
import { drawStrokeRuns, canBatchStroke, type StrokePath } from './strokeRuns.js';
import { roundedRectPath } from './roundedRectPath.js';

interface CanvasLayer<T> {
  draw(context: CanvasRenderingContext2D, colors: RenderColors, pass: T): boolean;
  release(): void;
}

export class Canvas2DRenderContext implements RenderSurfaceContext {
  public readonly backendId = 'canvas2d' as const;
  public get surfaceMode(): 'none' | 'software' {
    return this._context ? 'software' : 'none';
  }

  private paint = new Canvas2DPaintState(new RenderColors());
  private _canvas: HTMLCanvasElement | null = null;
  private _context: CanvasRenderingContext2D | null = null;
  private _disposed = false;
  private strokes: StrokePath[] | null = null;
  private layers?: Map<new (doc: Document) => CanvasLayer<unknown>, CanvasLayer<unknown> | null>;
  private gpuStrokes: GpuStrokes | null | undefined;
  private readonly _fonts = new Map<string, Canvas2DFont>();

  // Main chart surfaces are transparent too, not only interaction overlays.
  // Keep them on Chromium's normal alpha-compositing path by default.
  public constructor(private readonly _desynchronized = false) {}

  public attachCanvas(canvas: HTMLCanvasElement | null): void {
    if (this._canvas === canvas) return;
    this.releaseSurface();
    this._canvas = canvas;
    this.paint = new Canvas2DPaintState(new RenderColors(canvas?.ownerDocument, canvas ?? undefined));
    this._fonts.clear();
    // A new HTMLCanvasElement otherwise starts with a 300 x 150 backing store
    // even before this renderer has visible work.
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  public render(width: number, height: number, draw: RenderDrawCallback): boolean {
    if (this._disposed || !this._canvas) return false;
    const size = getChartPixelSize(width, height);
    if (size.width <= 0 || size.height <= 0) return false;
    if (!this.ensureSurface(size.width, size.height)) return false;

    const context = this._context;
    if (!context) return false;
    context.save();
    context.setTransform(size.scale, 0, 0, size.scale, 0, 0);
    context.clearRect(0, 0, width, height);
    this.paint.reset();
    try {
      draw(this);
      return true;
    } finally {
      context.restore();
    }
  }

  public drawLayer<T>(Layer: new (doc: Document) => CanvasLayer<T>, pass: T): boolean {
    const ctx = this._context;
    if (!ctx) return false;
    const layers = this.layers ??= new Map();
    let layer = layers.get(Layer);
    try {
      if (layer === undefined) {
        layer = new Layer(ctx.canvas.ownerDocument);
        layers.set(Layer, layer);
      }
      return layer?.draw(ctx, this.paint.colors, pass) ?? false;
    } catch {
      layer?.release();
      layers.set(Layer, null);
      return false;
    }
  }

  public drawImage(source: CanvasImageSource, x: number, y: number, width: number, height: number, opacity = 1): void {
    const context = this._context;
    if (!context || width <= 0 || height <= 0) return;
    const alpha = context.globalAlpha;
    context.globalAlpha = alpha * Math.max(0, Math.min(1, opacity));
    try {
      context.drawImage(source, x, y, width, height);
    } finally {
      context.globalAlpha = alpha;
    }
  }

  public drawRoundedRect(x: number, y: number, width: number, height: number, options: RoundedRectOptions = {}): void {
    const context = this._context;
    if (!context || width <= 0 || height <= 0) return;
    const radius = Math.max(0, Math.min(options.radius ?? 0, Math.min(width, height) / 2));
    context.beginPath();
    roundedRectPath(context, x, y, width, height, radius);
    this.fillAndStroke(context, options, x, y, width, height);
  }

  public drawRect(x: number, y: number, width: number, height: number, options: RectOptions = {}): void {
    const context = this._context;
    if (!context || width <= 0 || height <= 0) return;
    if (options.fillColor) {
      this.paint.setFillPaint(context, options.fillColor, x, y, width, height);
      context.fillRect(x, y, width, height);
    }
    if (options.strokeColor) {
      this.paint.setStrokeStyle(context, options.strokeColor);
      this.paint.setLineWidth(context, options.strokeWidth ?? 1);
      this.paint.setLineDash(context, resolveStrokePattern(options.lineStyle, options.dash));
      if (options.lineStyle) this.paint.setLineCap(context, resolveStrokeCap(options.lineStyle, 'butt'));
      context.strokeRect(x, y, width, height);
    }
  }

  public drawLine(x1: number, y1: number, x2: number, y2: number, options: LineOptions): void {
    const context = this._context;
    if (!context) return;
    context.beginPath();
    this.paint.setStrokeStyle(context, options.color);
    this.paint.setLineWidth(context, options.strokeWidth ?? 1);
    this.paint.setLineCap(context, resolveStrokeCap(options.lineStyle, options.cap ?? 'round'));
    this.paint.setLineJoin(context, 'round');
    this.paint.setLineDash(context, resolveStrokePattern(options.lineStyle, options.dash));
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  public drawText(text: string, x: number, y: number, options: TextOptions): void {
    const context = this._context;
    if (!context || !text) return;
    const size = options.fontSize ?? 12;
    const supplied = options.font as Partial<Canvas2DFont> | string | undefined;
    const font =
      typeof supplied === 'string' ? supplied : (supplied?.css ?? this.fontCss(size, options.bold, options.italic));
    this.paint.setFont(context, font);
    this.paint.setFillStyle(context, options.color);
    this.paint.setTextAlign(context, options.align ?? 'left');
    this.paint.setTextBaseline(context, 'alphabetic');
    let baselineY = y;
    if (options.baseline && options.baseline !== 'alphabetic') {
      const metrics = context.measureText(text);
      const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent ?? size * 0.8;
      const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent ?? size * 0.2;
      if (options.baseline === 'top') {
        baselineY = Math.round(baselineY + ascent);
      } else if (options.baseline === 'middle') {
        baselineY = Math.round(baselineY + (ascent - descent) / 2);
      } else if (options.baseline === 'bottom') {
        baselineY = Math.round(baselineY - descent);
      }
    }
    context.fillText(text, x, baselineY);
  }

  public drawCircle(cx: number, cy: number, radius: number, options: CircleOptions = {}): void {
    const context = this._context;
    if (!context || radius <= 0) return;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    this.fillAndStroke(context, options, cx - radius, cy - radius, radius * 2, radius * 2);
  }

  public drawArc(
    left: number,
    top: number,
    width: number,
    height: number,
    startAngleRadians: number,
    endAngleRadians: number,
    options: CircleOptions = {},
    useCenter = false,
  ): void {
    const context = this._context;
    if (!context || width <= 0 || height <= 0) return;
    const cx = left + width / 2;
    const cy = top + height / 2;
    context.beginPath();
    if (useCenter) context.moveTo(cx, cy);
    context.ellipse(cx, cy, width / 2, height / 2, 0, startAngleRadians, endAngleRadians);
    if (useCenter) context.closePath();
    this.fillAndStroke(context, options, left, top, width, height);
  }

  public batchLineStrokes(draw: () => void): boolean {
    const context = this._context;
    if (!context || this.strokes) return false;
    const strokes: StrokePath[] = [];
    this.strokes = strokes;
    try { draw(); } finally { this.strokes = null; }
    const segments = strokes.reduce((sum, stroke) => sum + Math.max(0, stroke.points.length - 1), 0);
    const compatible = strokes.length >= 8 && segments >= 128 && strokes.every(({options}) => canBatchStroke(options, this.paint));
    if (compatible) {
      if (this.gpuStrokes === undefined) {
        try { this.gpuStrokes = GpuStrokes.acquire(context.canvas.ownerDocument); } catch { this.gpuStrokes = null; }
      }
      if (this.gpuStrokes?.draw(context, strokes, this.paint.colors, segments)) return true;
    }
    drawStrokeRuns(context, strokes, this.paint, (p, o) => this.drawPath(p, o));
    return true;
  }

  public drawPath(points: Array<{ x: number; y: number }>, options: PathOptions = {}): void {
    const context = this._context;
    if (!context || points.length === 0) return;
    if (this.strokes) { this.strokes.push({ points, options }); return; }
    context.beginPath();
    this.paint.setLineCap(context, resolveStrokeCap(options.lineStyle, options.cap ?? 'butt'));
    this.paint.setLineJoin(context, options.join ?? 'miter');
    const first = requiredAt(points, 0);
    context.moveTo(first.x, first.y);
    for (let index = 1; index < points.length; index += 1) {
      context.lineTo(requiredAt(points, index).x, requiredAt(points, index).y);
    }
    if (options.closed) context.closePath();
    let minX = first.x, maxX = minX, minY = first.y, maxY = minY;
    const fill = options.fillColor;
    if (fill && typeof fill !== 'string' && fill.coordinates !== 'absolute') {
      for (let index = 1; index < points.length; index += 1) {
        const point = requiredAt(points, index);
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      }
    }
    const previousDashOffset = context.lineDashOffset;
    context.lineDashOffset = options.dashOffset ?? 0;
    try {
      this.fillAndStroke(context, options, minX, minY, maxX - minX, maxY - minY);
    } finally {
      context.lineDashOffset = previousDashOffset;
    }
  }

  public setOpacity(opacity: number): void {
    if (this._context) this._context.globalAlpha = opacity;
  }

  public save(): void {
    this._context?.save();
    this.paint.save();
  }

  public restore(): void {
    this._context?.restore();
    this.paint.restore();
  }

  public clipRect(x: number, y: number, width: number, height: number): void {
    const context = this._context;
    if (!context || width <= 0 || height <= 0) return;
    context.beginPath();
    context.rect(x, y, width, height);
    context.clip();
  }

  public translate(x: number, y: number): void {
    this._context?.translate(x, y);
  }
  public scale(x: number, y: number): void {
    this._context?.scale(x, y);
  }
  public rotate(degrees: number): void {
    this._context?.rotate((degrees * Math.PI) / 180);
  }

  public clear(color: string): void {
    const context = this._context;
    if (!context) return;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this._canvas?.width ?? 0, this._canvas?.height ?? 0);
    const resolved = this.paint.colors.resolve(color);
    const [, , , alpha] = this.paint.colors.parse(resolved);
    if (alpha > 0) {
      context.fillStyle = resolved;
      context.fillRect(0, 0, this._canvas?.width ?? 0, this._canvas?.height ?? 0);
    }
    context.restore();
  }

  public getFont(fontSize: number, fontWeight = 400): Canvas2DFont {
    const key = `${fontSize}:${fontWeight}`;
    const cached = this._fonts.get(key);
    if (cached) return cached;
    const font: Canvas2DFont = {
      css: this.fontCss(fontSize, false, false, fontWeight),
      measureText: (text: string) => {
        const context = this._context;
        if (!context) return Math.max(text.length * fontSize * 0.62, fontSize * 2);
        const previous = context.font;
        context.font = font.css;
        const width = context.measureText(text).width;
        context.font = previous;
        return width;
      },
    };
    if (this._fonts.size >= 64) {
      const oldest = this._fonts.keys().next().value;
      if (oldest !== undefined) this._fonts.delete(oldest);
    }
    this._fonts.set(key, font);
    return font;
  }

  public measureText(text: string, fontSize: number, font?: unknown, weight = 400): number {
    const context = this._context;
    if (!context) return Math.max(text.length * fontSize * 0.62, fontSize * 2);
    const previous = context.font;
    const supplied = font as Partial<Canvas2DFont> | string | undefined;
    context.font = typeof supplied === 'string' ? supplied : (supplied?.css ?? this.fontCss(fontSize, false, false, weight));
    const width = context.measureText(text).width;
    context.font = previous;
    return width;
  }

  public invalidateColorCache(): void {
    this.paint.colors.clear();
    this._fonts.clear();
    this.paint.releaseSurface();
  }

  public dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._fonts.clear();
    this.releaseSurface();
    this._canvas = null;
  }

  /**
   * Drop the backing store while this surface has no visible content.
   * Canvas pixels are transparent by default, but an allocated backing store
   * still consumes width × height × 4 bytes. Overlay layers such as the
   * crosshair can therefore release their surface while idle.
   */
  public releaseSurface(): void {
    this.layers?.forEach(layer => layer?.release());
    this.layers = undefined;
    this.gpuStrokes?.release();
    this.gpuStrokes = undefined;
    this._context = null;
    this.paint.releaseSurface();
    if (this._canvas) {
      this._canvas.width = 0;
      this._canvas.height = 0;
    }
  }

  private ensureSurface(width: number, height: number): boolean {
    const canvas = this._canvas;
    if (!canvas) return false;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    this._context ??=
      canvas.getContext('2d', { alpha: true, desynchronized: this._desynchronized }) ?? canvas.getContext('2d');
    return this._context != null;
  }

  private fillAndStroke(
    context: CanvasRenderingContext2D,
    options: RectOptions | CircleOptions | PathOptions | RoundedRectOptions,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    if (options.fillColor) {
      this.paint.setFillPaint(context, options.fillColor, x, y, width, height);
      context.fill();
    }
    if (options.strokeColor) {
      this.paint.setStrokeStyle(context, options.strokeColor);
      this.paint.setLineWidth(context, options.strokeWidth ?? 1);
      this.paint.setLineDash(context, resolveStrokePattern(options.lineStyle, options.dash));
      if (options.lineStyle && options.lineStyle !== 'solid')
        this.paint.setLineCap(context, resolveStrokeCap(options.lineStyle, 'butt'));
      context.stroke();
    }
  }

  private fontCss(size: number, bold = false, italic = false, weight = bold ? 700 : 400): string {
    const family =
      typeof document === 'undefined'
        ? 'sans-serif'
        : this.paint.colors.resolve(`var(${CHART_FONT_FAMILY_RESOURCE}, var(--font-family-base, system-ui, sans-serif))`);
    return `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
  }
}
