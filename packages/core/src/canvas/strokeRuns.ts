/** Provides stroke path, can batch stroke, and first for stroke runs. */

import type { PathOptions } from '../rendering/RenderContext.js';
import type { Canvas2DPaintState } from './drawState.js';

type Point = { x: number; y: number };
export interface StrokePath { points: Point[]; options: PathOptions }

export function canBatchStroke(options: PathOptions, paint: Canvas2DPaintState): boolean {
  const width = options.strokeWidth ?? 1;
  if (!options.strokeColor || options.fillColor || options.closed || options.cap !== 'round' || options.join !== 'round' ||
    options.dash?.length || (options.lineStyle && options.lineStyle !== 'solid') || !Number.isFinite(width) || width <= 0)
    return false;
  return /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{3}f|[\da-f]{6}ff)$/i.test(paint.colors.resolve(options.strokeColor));
}

export function drawStrokeRuns(context: CanvasRenderingContext2D, strokes: StrokePath[], paint: Canvas2DPaintState,
  ordinary: (points: Point[], options: PathOptions) => void): void {
  for (let i = 0; i < strokes.length;) {
    const first = strokes[i]!;
    const o = first.options;
    let end = i + 1;
    if (canBatchStroke(o, paint)) {
      while (end < strokes.length) {
        const next = strokes[end]!.options;
        if (next.strokeColor !== o.strokeColor || next.strokeWidth !== o.strokeWidth || !canBatchStroke(next, paint)) break;
        end++;
      }
    }
    if (end === i + 1) ordinary(first.points, o);
    else {
      paint.setStrokeStyle(context, o.strokeColor!);
      paint.setLineWidth(context, o.strokeWidth ?? 1);
      paint.setLineDash(context, []);
      paint.setLineCap(context, 'round');
      paint.setLineJoin(context, 'round');
      context.beginPath();
      for (let j = i; j < end; j++) {
        const points = strokes[j]!.points;
        context.moveTo(points[0]!.x, points[0]!.y);
        for (let k = 1; k < points.length; k++) context.lineTo(points[k]!.x, points[k]!.y);
      }
      context.stroke();
    }
    i = end;
  }
}
