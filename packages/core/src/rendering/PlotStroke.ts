/** Provides snap plot coordinate, plot line, and offset for plot stroke. */

import { interpolateLine, type LineInterpolation } from './smoothLine.js';
import { CHART_PIXEL_RATIO } from './ChartPixelRatio.js';

/** Minimal structural context; accepts native Canvas2D and Immediate2DContext directly. */
export interface PlotStrokeContext {
  save(): void; restore(): void; beginPath(): void; stroke(): void;
  moveTo(x: number, y: number): void; lineTo(x: number, y: number): void;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
}

export function snapPlotCoordinate(value: number, strokeWidth = 1, pixelRatio = CHART_PIXEL_RATIO): number {
  if (!Number.isFinite(value)) return value;
  const offset = Math.round(strokeWidth * pixelRatio) % 2 === 1 ? 0.5 : 0;
  return (Math.round(value * pixelRatio + offset) - offset) / pixelRatio;
}

/** Caller supplies projected, clipped points and owns presentation timing. */
export function drawPlotLine(context: PlotStrokeContext, points: readonly { x: number; y: number }[], color: string,
  lineWidth: number, style = 'line', pixelRatio = CHART_PIXEL_RATIO, interpolation?: LineInterpolation): void {
  if (!points.length) return;
  context.save();
  try {
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.beginPath();
    let first = true;
    const mode = style === 'stepline' || style === 'steplinebr' ? 'step-after' : interpolation;
    for (const point of interpolateLine(points.slice(), mode)) {
      const x = snapPlotCoordinate(point.x, lineWidth, pixelRatio);
      const y = snapPlotCoordinate(point.y, lineWidth, pixelRatio);
      if (first) context.moveTo(x, y);
      else context.lineTo(x, y);
      first = false;
    }
    context.stroke();
  } finally { context.restore(); }
}
