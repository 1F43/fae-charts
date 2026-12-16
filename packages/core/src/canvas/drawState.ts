/** Provides canvas2 d font, canvas2 d paint state, and resolved for draw state. */

import { RenderColors } from '../rendering/colors.js';
import { requiredAt } from '../data/arrayAccess.js';
import type { RenderPaint } from '../rendering/RenderContext.js';

export type Canvas2DFont = {
  css: string;
  measureText: (text: string) => number;
};

type Canvas2DDrawState = {
  fillStyle: string | CanvasGradient | CanvasPattern | null;
  strokeStyle: string | null;
  lineWidth: number | null;
  lineDash: string | null;
  lineCap: CanvasLineCap | null;
  lineJoin: CanvasLineJoin | null;
  font: string | null;
  textAlign: CanvasTextAlign | null;
  textBaseline: CanvasTextBaseline | null;
};

function emptyDrawState(): Canvas2DDrawState {
  return {
    fillStyle: null,
    strokeStyle: null,
    lineWidth: null,
    lineDash: null,
    lineCap: null,
    lineJoin: null,
    font: null,
    textAlign: null,
    textBaseline: null,
  };
}

export class Canvas2DPaintState {
  private current = emptyDrawState();
  private readonly stack: Canvas2DDrawState[] = [];
  private readonly gradients = new Map<string, CanvasGradient>();

  constructor(readonly colors: RenderColors) {}

  save(): void {
    this.stack.push({ ...this.current });
  }

  restore(): void {
    this.current = this.stack.pop() ?? emptyDrawState();
  }

  reset(): void {
    this.current = emptyDrawState();
    this.stack.length = 0;
  }

  releaseSurface(): void {
    this.reset();
    this.gradients.clear();
  }

  setFillStyle(context: CanvasRenderingContext2D, color: string): void {
    const resolved = this.colors.resolve(color);
    if (this.current.fillStyle === resolved) return;
    context.fillStyle = resolved;
    this.current.fillStyle = resolved;
  }

  setFillPaint(
    context: CanvasRenderingContext2D,
    paint: RenderPaint,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    if (typeof paint === 'string') {
      this.setFillStyle(context, paint);
      return;
    }
    const coordinates = paint.coordinates ?? 'relative';
    const x0 = coordinates === 'relative' ? x + paint.x0 * width : paint.x0;
    const y0 = coordinates === 'relative' ? y + paint.y0 * height : paint.y0;
    const x1 = coordinates === 'relative' ? x + paint.x1 * width : paint.x1;
    const y1 = coordinates === 'relative' ? y + paint.y1 * height : paint.y1;
    const stops = paint.stops.length > 0 ? paint.stops : [{ offset: 0, color: 'transparent' }];
    const resolvedStops = stops.map((stop) => ({
      offset: Math.max(0, Math.min(1, Number(stop.offset) || 0)),
      color: this.colors.resolve(stop.color),
    }));
    if (typeof context.createLinearGradient !== 'function') {
      this.setFillStyle(context, requiredAt(resolvedStops, 0).color);
      return;
    }
    const key = `${x0},${y0},${x1},${y1}|${resolvedStops.map((stop) => `${stop.offset}:${stop.color}`).join('|')}`;
    let gradient = this.gradients.get(key);
    if (!gradient) {
      gradient = context.createLinearGradient(x0, y0, x1, y1);
      for (const stop of resolvedStops) gradient.addColorStop(stop.offset, stop.color);
      this.gradients.set(key, gradient);
      if (this.gradients.size > 32) {
        const oldest = this.gradients.keys().next().value;
        if (oldest !== undefined) this.gradients.delete(oldest);
      }
    } else {
      this.gradients.delete(key);
      this.gradients.set(key, gradient);
    }
    if (this.current.fillStyle === gradient) return;
    context.fillStyle = gradient;
    this.current.fillStyle = gradient;
  }

  setStrokeStyle(context: CanvasRenderingContext2D, color: string): void {
    const resolved = this.colors.resolve(color);
    if (this.current.strokeStyle === resolved) return;
    context.strokeStyle = resolved;
    this.current.strokeStyle = resolved;
  }

  setLineWidth(context: CanvasRenderingContext2D, width: number): void {
    if (this.current.lineWidth === width) return;
    context.lineWidth = width;
    this.current.lineWidth = width;
  }

  setLineDash(context: CanvasRenderingContext2D, dash: readonly number[]): void {
    const key = dash.join(',');
    if (this.current.lineDash === key) return;
    context.setLineDash(dash as number[]);
    this.current.lineDash = key;
  }

  setLineCap(context: CanvasRenderingContext2D, cap: CanvasLineCap): void {
    if (this.current.lineCap === cap) return;
    context.lineCap = cap;
    this.current.lineCap = cap;
  }

  setLineJoin(context: CanvasRenderingContext2D, join: CanvasLineJoin): void {
    if (this.current.lineJoin === join) return;
    context.lineJoin = join;
    this.current.lineJoin = join;
  }

  setFont(context: CanvasRenderingContext2D, font: string): void {
    if (this.current.font === font) return;
    context.font = font;
    this.current.font = font;
  }

  setTextAlign(context: CanvasRenderingContext2D, align: CanvasTextAlign): void {
    if (this.current.textAlign === align) return;
    context.textAlign = align;
    this.current.textAlign = align;
  }

  setTextBaseline(context: CanvasRenderingContext2D, baseline: CanvasTextBaseline): void {
    if (this.current.textBaseline === baseline) return;
    context.textBaseline = baseline;
    this.current.textBaseline = baseline;
  }
}
