/** Connects model, paint, and radial for composition. */

import { defaultChartMetrics, fitChartLabel, markPaint, presentationOf, type ChartWindows } from '@fae-suite/charts-core';
import { datum, type Datum, type Point, type Series } from './model.js';
import type { Mark, Scene } from './paint.js';
import { drawGauge, drawPolar, drawRadar, drawSlices } from './radial.js';
import { drawFunnel, drawSankey } from './flow.js';
import { drawMap } from './geography.js';
import { drawTiles } from './tiles.js';

interface State {
  windows: ChartWindows;
  branches: Datum[];
  positions: Map<string, Point>;
  range?: Point;
  back(depth: number): void;
  move(name: string, point: Point): void;
  filter(range: Point): void;
}

function frame(scene: Scene, layer: Series, seriesIndex: number, state: State) {
  const { ctx, style, plot, marks, option } = scene;
  const { width, height } = plot.bounds;
  const metrics = style.metrics ?? defaultChartMetrics;
  const p = presentationOf(metrics);
  const length = (value: unknown, span: number) =>
    typeof value === 'string' && value.endsWith('%') ? parseFloat(value) * span / 100 : Number(value ?? span);
  const left = length(layer.left ?? 0, width), top = length(layer.top ?? 0, height);
  const w = Math.max(0, width - left - length(layer.right ?? 0, width));
  const h = Math.max(0, height - top - length(layer.bottom ?? 0, height));
  const rows = state.branches.at(-1)?.children ?? layer.data?.map(datum) ?? [];
  const indices = new Map(rows.map((row, i) => [row, i]));
  const visible = rows.filter(row => option.legend?.selected?.[row.name ?? ''] !== false);
  const palette = option.color ?? style.palette;
  const color = (row: Datum) => row.itemStyle?.color ?? palette[(indices.get(row) ?? marks.length) % palette.length] ?? style.accent;
  function text(value: string, x: number, y: number, align: CanvasTextAlign = 'center', max = width, ink = style.text, canvas = ctx) {
    if (max <= 0) return;
    canvas.fillStyle = ink; canvas.textAlign = align; canvas.textBaseline = 'middle';
    canvas.fillText(fitChartLabel(value, max, s => canvas.measureText(s).width), x, y);
  }
  function target(row: Datum, path: Path2D, x: number, y: number, fill = color(row), index?: number): Mark {
    const mark = { seriesIndex, dataIndex: index ?? indices.get(row) ?? indices.size + marks.length, row, path, color: fill, x, y };
    marks.push(mark);
    return mark;
  }
  function paint(canvas: CanvasRenderingContext2D, path: Path2D, fill: string, opacity = 1, outline = layer.itemStyle) {
    canvas.save();
    canvas.globalAlpha *= opacity;
    canvas.fillStyle = fill; canvas.fill(path, 'evenodd');
    const border = outline?.borderWidth ?? 0;
    if (border > 0) {
      canvas.lineWidth = border; canvas.strokeStyle = outline?.borderColor ?? style.background;
      canvas.stroke(path);
    }
    canvas.restore();
  }
  function paintHover(canvas: CanvasRenderingContext2D, path: Path2D, fill: string) {
    const { fillColor, strokeColor, strokeWidth } = markPaint(fill, style.background, true, metrics, style.markWeights);
    canvas.save();
    canvas.clip(path, 'evenodd');
    paint(canvas, path, style.resolveColor?.(fillColor) ?? fill, 1, {
      borderColor: style.resolveColor?.(strokeColor) ?? strokeColor,
      borderWidth: 2 * strokeWidth,
    });
    canvas.restore();
  }
  function project(axis: 'x' | 'y', t: number) {
    const { min, max } = state.windows[axis];
    return (axis === 'x' ? left : top) + (axis === 'x' ? w : h) * (100*t - min) / (max - min);
  }
  return { ...scene, layer, seriesIndex, state, width, height, w, h, left, top, visible, metrics, p, project, length, text, target, color, paint, paintHover };
}
export type Frame = ReturnType<typeof frame>;

export function paintComposition(scene: Scene, layer: Series, index: number, state: State) {
  const f = frame(scene, layer, index, state);
  switch (layer.type) {
    case 'pie': case 'sunburst': return drawSlices(f);
    case 'bar': return drawPolar(f);
    case 'gauge': return drawGauge(f);
    case 'radar': return drawRadar(f);
    case 'map': return drawMap(f);
    case 'funnel': return drawFunnel(f);
    case 'sankey': return drawSankey(f);
    case 'treemap': return drawTiles(f);
  }
}
