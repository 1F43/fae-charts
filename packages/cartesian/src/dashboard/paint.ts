/** Provides scene, polygon, and brighter for paint. */

import { defaultChartMetrics, parseColorLiteral, markProgress, interpolateLine, presentationOf, fitMarkRadius } from '@fae-suite/charts-core';
import { datum, type DashboardOption, type Datum, type Point, type Series, type Shape } from './model.js';
import { values, type Plot } from './plot.js';
import type { DashboardStyle } from './style.js';

export interface Mark {
  seriesIndex: number; dataIndex: number; x: number; y: number;
  path?: Path2D; color: string; radius?: number; row: Datum;
  pointRadius?: number;
  hover?: (ctx: CanvasRenderingContext2D) => void;
  action?: () => void;
  drag?: (x: number, y: number) => void;
  link?: { source: string; target: string };
  label?: string;
}
export interface Scene {
  progress: number;
  targetSeries?: Series[];
  ctx: CanvasRenderingContext2D;
  option: DashboardOption;
  series: Series[];
  style: DashboardStyle;
  plot: Plot;
  marks: Mark[];
  color(seriesIndex: number, dataIndex?: number): string;
}

export function polygon(points: number[][]) {
  const path = new Path2D();
  for (const point of points) path.lineTo(point[0]!, point[1]!);
  path.closePath();
  return path;
}
function custom(ctx: CanvasRenderingContext2D, shape: Shape, hit?: Path2D): Point | undefined {
  if (shape.children) {
    let center: Point | undefined;
    for (const child of shape.children) center = custom(ctx, child, hit) ?? center;
    return center;
  }
  const { x = 0, y = 0, width = 0, height = 0, r = 0, cx = 0, cy = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0, points } = shape.shape ?? {};
  const path = points ? polygon(points) : new Path2D();
  let center: Point | undefined;
  if (shape.type === 'rect') { path.roundRect(x, y, width, height, r); center = [x + width / 2, y + height / 2]; }
  if (shape.type === 'circle') { path.arc(cx, cy, r, 0, 2 * Math.PI); center = [cx, cy]; }
  if (shape.type === 'line') { path.moveTo(x1, y1); path.lineTo(x2, y2); }
  const paint = hit ? shape.style ?? {} : { ...shape.style, ...shape.emphasis?.style };
  const opacity = ctx.globalAlpha;
  ctx.globalAlpha *= paint.opacity ?? 1;
  if (paint.fill) { ctx.fillStyle = paint.fill; ctx.fill(path); }
  if (paint.stroke) { ctx.strokeStyle = paint.stroke; ctx.lineWidth = paint.lineWidth ?? 1; ctx.stroke(path); }
  ctx.globalAlpha = opacity;
  hit?.addPath(path);
  return center;
}

interface Area {
  path: Path2D;
  stroke: Path2D;
  color: string | CanvasGradient;
  active: string | CanvasGradient;
  opacity: number;
  width: number;
}

export function brighter(color: string, factor: number) {
  const rgba = parseColorLiteral(color);
  if (!rgba) return color;
  const channel = (n: number) => Math.min(255, Math.floor(n * factor));
  return 'rgba(' + rgba.slice(0, 3).map(channel).join(',') + ',' + rgba[3] + ')';
}

function paintAreas(ctx: CanvasRenderingContext2D, areas: Area[], hover: boolean) {
  for (const area of areas) {
    ctx.globalAlpha = area.opacity;
    ctx.fillStyle = hover ? area.active : area.color;
    ctx.fill(area.path);
  }
  ctx.globalAlpha = 1;
  for (const area of areas) if (area.width > 0) {
    ctx.lineWidth = area.width;
    ctx.strokeStyle = hover ? area.active : area.color;
    ctx.stroke(area.stroke);
  }
}

function line(ctx: CanvasRenderingContext2D, layer: Series, points: Point[], base: Point[], color: string | CanvasGradient,
  width: number, active: string | CanvasGradient, areas?: Area[]) {
  const path = new Path2D();
  const swapped = layer.smoothMonotone === 'y';
  const mode = layer.smooth ? 'smooth' : layer.step === 'start' ? 'step-before' : layer.step === 'end' ? 'step-after' : layer.step ? 'step-middle' : 'linear';
  const curve = (data: Point[]) => interpolateLine(data.map(([x,y]) => swapped ? { x: y, y: x } : { x, y }), mode);
  function append(data: Point[], reverse = false) {
    if (!layer.smooth || !layer.smoothMonotone) {
      const run = curve(data);
      for (const { x,y } of reverse ? run.reverse() : run) path.lineTo(swapped ? y : x, swapped ? x : y);
      return;
    }
    if (reverse) data.reverse();
    path.lineTo(...data[0]!);
    for (let i=1; i<data.length; i++) {
      const [x,y] = data[i-1]!, [u,v] = data[i]!;
      const dx = swapped ? 0 : (u-x)/2, dy = swapped ? (v-y)/2 : 0;
      path.bezierCurveTo(x+(i===1 ? 0 : dx),y+(i===1 ? 0 : dy),
        u-(i===data.length-1 ? 0 : dx),v-(i===data.length-1 ? 0 : dy),u,v);
    }
  }
  append(points);
  const stroke = layer.areaStyle && width > 0 ? new Path2D(path) : path;
  if (layer.areaStyle) {
    append(base,true);
    path.closePath();
    const area = { path, stroke, color, active, width, opacity: layer.areaStyle.opacity ?? .3 };
    if (areas) areas.push(area);
    else paintAreas(ctx, [area], false);
  } else if (width > 0) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(stroke);
  }
  points.length = base.length = 0;
}

export function paintPlot(scene: Scene) {
  const { ctx, plot, option, series, style, marks, progress } = scene;
  const { horizontal, bounds: b } = plot;
  const metrics = style.metrics ?? defaultChartMetrics;
  const areas: Area[] | undefined = progress === 1 && series.some(layer => layer.areaStyle)
    && series.every(layer => layer.type === 'line') ? [] : undefined;
  const edge = series.reduce((width, layer) => layer.type === 'line' && layer.clip !== false
    ? Math.max(width, (layer.lineStyle?.width ?? metrics.lineWidth) / 2) : width, 0);
  const axes = () => {
    plot.axes(ctx);
    ctx.beginPath(); ctx.rect(b.left - edge, b.top - edge, b.right - b.left + 2*edge, b.bottom - b.top + 2*edge); ctx.clip();
  };
  axes();
  const group = (layer: Series) => layer.stack ?? series.indexOf(layer);
  const groups = [...new Set(series.filter((s, i) => s.type === 'bar' && plot.rows[i]?.length).map(group))];
  series.forEach((layer, si) => {
    const p = presentationOf(metrics);
    const tracing = progress < 1 && layer.type === 'line';
    if (tracing) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(b.left, b.top, (b.right - b.left) * (horizontal ? 1 : progress), (b.bottom - b.top) * (horizontal ? progress : 1));
      ctx.clip();
    }
    const points: Point[] = [], bases: Point[] = [];
    const inkFor = (hover: boolean) => {
      const ink = (color: string) => hover ? brighter(color, p.areaHoverBrightness) : color;
      const pieces = option.visualMap?.pieces;
      if (!pieces?.length) return ink(scene.color(si));
      const gradient = ctx.createLinearGradient(0, b.bottom, 0, b.top);
      const stop = Math.max(0, Math.min(1, (b.bottom - plot.y.pixel(pieces.at(-1)!.gte)) / (b.bottom - b.top)));
      for (const piece of pieces) gradient.addColorStop(stop, ink(style.resolveColor?.(piece.color) ?? piece.color));
      return gradient;
    };
    const pieces = option.visualMap?.pieces;
    const stroke = inkFor(false), active = areas ? inkFor(true) : stroke;
    const flush = () => line(ctx, layer, points, bases, stroke, layer.lineStyle?.width ?? metrics.lineWidth, active, areas);
    plot.rows[si]!.forEach(({ point, base }, i) => {
      let [x, y] = plot.coord(point);
      if (!Number.isFinite(x + y)) { if (points.length) flush(); return; }
      const v = values(layer, i), color = scene.color(si, i);
      let path: Path2D | undefined;
      let radius = style.markRadius, pointRadius: number | undefined, hover: Mark['hover'];
      let ink = color;
      const row = datum(layer.data![i]!);
      const t = markProgress(progress, i, plot.rows[si]!.length);
      if (layer.renderItem) {
        const shape = layer.renderItem({ itemPayload: layer.itemPayload, dataIndex: i }, {
          value: j => v[j]!, coord: plot.coord, visual: () => color,
          size: ([w, h]) => [plot.x.size() * w, plot.y.size() * h],
        });
        if (!shape) return;
        path = new Path2D();
        if (t < 1) {
          const payload = layer.itemPayload;
          const point = shape.type === 'circle';
          const spread = payload?.expandWidth === true;
          const change = Number(v[Number(payload?.changeIndex)]);
          const origin = Number(v[Number(payload?.originIndex ?? (change < 0 ? 2 : 1))]);
          if (!point && !spread && Number.isFinite(origin)) {
            if (horizontal) x = plot.x.pixel(origin);
            else y = plot.y.pixel(origin);
          }
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(point || horizontal !== spread ? t : 1, point || horizontal === spread ? t : 1);
          ctx.translate(-x, -y);
        }
        [x, y] = custom(ctx, shape, path) ?? [x, y];
        if (t < 1) ctx.restore();
        if (shape.type === 'circle') pointRadius = shape.shape?.r;
        else hover = target => { custom(target, shape); };
      } else if (layer.type === 'bar') {
        const histogram = layer.barWidth === '100%';
        const slot = (horizontal ? plot.y : plot.x).size();
        const count = groups.length;
        const width = histogram ? Math.abs(plot.x.pixel(v[1]!) - plot.x.pixel(v[0]!)) :
          Math.min(Number(layer.barMaxWidth ?? p.barMaxWidth), slot * p.barWidthRatio / (count + p.barGroupGapRatio * (count - 1)));
        const offset = (groups.indexOf(group(layer)) - (count - 1) / 2) * width * (1 + p.barGroupGapRatio) - width / 2;
        const scale = horizontal ? plot.x : plot.y;
        const origin = scale.pixel(base);
        if (t < 1) {
          const start = layer.stack ? scale.pixel(0) : origin;
          if (horizontal) x = start + (x - start) * t;
          else y = start + (y - start) * t;
        }
        const from = layer.stack && t < 1 ? scale.pixel(base * t) : origin;
        const a = horizontal ? from : x + offset, c = horizontal ? y + offset : from;
        const w = horizontal ? x - from : width, h = horizontal ? width : y - from;
        radius = layer.large ? 0 : fitMarkRadius(radius ?? 0, Math.abs(w), Math.abs(h));
        const paint = row.itemStyle ?? layer.itemStyle;
        const border = layer.large ? 0 : Math.min(paint?.borderWidth ?? 0, Math.abs(w), Math.abs(h));
        const dx = Math.sign(w) * border, dy = Math.sign(h) * border;
        const bar = path = new Path2D();
        path.roundRect(a + dx/2, c + dy/2, w - dx, h - dy, radius);
        ctx.fillStyle = color; ctx.fill(path);
        if (paint?.borderColor && border) {
          ctx.strokeStyle = paint.borderColor; ctx.lineWidth = border; ctx.stroke(path);
        }
        const active = row.emphasis?.itemStyle ?? layer.emphasis?.itemStyle;
        hover = target => {
          target.fillStyle = active?.color ?? color; target.fill(bar);
          target.strokeStyle = active?.borderColor ?? color; target.lineWidth = active?.borderWidth ?? metrics.markHoverStrokeWidth;
          target.stroke(bar);
        };
        x = a + w / 2; y = c + h / 2;
      } else if (layer.type === 'line') {
        if (pieces) ink = pieces.filter(piece => piece.gte <= point[1]).at(-1)?.color ?? color;
        points.push([x, y]);
        if (layer.areaStyle) bases.push(horizontal ? [plot.x.pixel(base), y] : [x, plot.y.pixel(base)]);
        pointRadius = metrics.pointRadius;
      } else {
        const size = layer.symbolSize;
        const diameter = typeof size === 'function' ? size(v as number[]) : Array.isArray(size) ? size[1]! : size ?? 2 * metrics.pointRadius;
        if (!diameter) return;
        pointRadius = diameter * t / 2;
        if (x + pointRadius < b.left || x - pointRadius > b.right || y + pointRadius < b.top || y - pointRadius > b.bottom) return;
        ctx.beginPath(); ctx.arc(x, y, pointRadius, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.globalAlpha = layer.itemStyle?.opacity ?? 1; ctx.fill(); ctx.globalAlpha = 1;
      }
      if (!layer.silent) marks.push({ x, y, path, color: ink, radius, pointRadius, hover, seriesIndex: si, dataIndex: i, row });
    });
    if (points.length) flush();
    if (tracing) ctx.restore();
  });
  if (!areas?.length) return;
  paintAreas(ctx, areas, false);
  const transform = ctx.getTransform();
  const font = ctx.font;
  let emphasized = false;
  return (hover: boolean) => {
    if (hover === emphasized) return;
    emphasized = hover;
    ctx.save();
    ctx.setTransform(transform);
    ctx.clearRect(0, 0, b.width, b.height);
    ctx.fillStyle = option.backgroundColor ?? style.background;
    ctx.fillRect(0, 0, b.width, b.height);
    ctx.font = font;
    axes();
    paintAreas(ctx, areas, hover);
    ctx.restore();
  };
}
