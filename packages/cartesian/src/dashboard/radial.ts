/** Provides slices, polar, and radar for radial. */

import { markPaint, numericTickPlan } from '@fae-suite/charts-core';
import type { Frame } from './composition.js';
import { datum, type Datum, type Point } from './model.js';
import { polygon } from './paint.js';
import { dashboardValue } from './format.js';

const turn = 2 * Math.PI;
const degree = turn / 360;
function circle({ left, top, w, h }: Frame, cy = top + h / 2) {
  const cx = left + w / 2;
  const at = (angle: number, r: number): Point => [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  return { cx, cy, at, size: Math.min(w,h) / 2 };
}

function sector({ cx, cy, at }: ReturnType<typeof circle>, from: number, to: number, inner: number, outer: number, radius: number) {
  const path = new Path2D();
  if (outer <= inner || to === from) return path;
  const span = Math.abs(to - from), sign = Math.sign(to - from);
  const corner = span >= turn ? 0 : Math.min(radius, (outer-inner)/2, outer*span/3);
  const edge = Math.min(corner, inner*span/3);
  const u = sign*corner/outer, v = inner ? sign*edge/inner : 0;
  path.moveTo(...at(from, outer-corner));
  path.quadraticCurveTo(...at(from,outer), ...at(from+u,outer));
  path.arc(cx,cy,outer,from+u,to-u,sign < 0);
  path.quadraticCurveTo(...at(to,outer), ...at(to,outer-corner));
  path.lineTo(...at(to,inner+edge));
  if (inner) {
    path.quadraticCurveTo(...at(to,inner), ...at(to-v,inner));
    path.arc(cx,cy,inner,to-v,from+v,sign > 0);
    path.quadraticCurveTo(...at(from,inner), ...at(from,inner+edge));
  }
  path.closePath();
  return path;
}

const depth = (nodes: Datum[]): number => nodes.reduce((n,row) => Math.max(n,1 + (row.children ? depth(row.children) : 0)),0);
export function drawSlices(f: Frame) {
  const { layer, visible, length, p, style, ctx, text, state } = f;
  const c = circle(f), { at, size } = c;
  const tree = layer.type === 'sunburst';
  const [a,b] = Array.isArray(layer.radius) ? layer.radius : [0,layer.radius];
  const inner = length(a,size), outer = length(b,size);
  const ring = (outer-inner) / Math.max(1, depth(visible));
  const origin = -(layer.startAngle ?? 90)*degree;
  const sweep = layer.clockwise === false ? -turn : turn;
  const limit = origin + sweep*f.progress;
  const last = new Map<number,number[]>();
  function draw(nodes: Datum[], start: number, span: number, r: number) {
    const total = nodes.reduce((sum,d) => sum + Number(d.value),0);
    if (!total) return;
    const ordered = tree ? [...nodes].sort((a,b) => Number(b.value)-Number(a.value)) : nodes;
    for (const row of ordered) {
      const fraction = Number(row.value)/total, angle = span*fraction;
      const mid = start + angle/2, gap = (layer.padAngle ?? 0)*degree/2;
      const inset = Math.sign(angle)*gap;
      const from = start + inset, end = start + angle - inset;
      const to = tree || f.progress === 1 ? end : angle > 0 ? Math.min(end,limit) : Math.max(end,limit);
      start += angle;
      if (!angle || (to-from)*angle <= 0) continue;
      const band = tree ? ring*f.progress : ring;
      const shape = (extra: number) => sector(c,from,to,r,r+band+extra,style.markRadius ?? 0);
      const path = shape(0), color = f.color(row);
      const [x,y] = at(mid,r+band/2);
      const mark = f.target(row,path,x,y,color);
      f.paint(ctx,path,color);
      const showLabel = to === end && layer.label?.show && Math.abs(angle) >= Number(layer.label.minAngle ?? 0)*degree;
      if (tree) {
        const label = (canvas: CanvasRenderingContext2D) => {
          canvas.save(); canvas.clip(path); canvas.translate(x,y);
          canvas.rotate(mid + (Math.sin(mid) > 0 ? -turn/4 : turn/4));
          canvas.font = style.fontSize + 'px ' + style.fontFamily;
          text(row.name ?? '',0,0,'center',Math.abs(angle)*(r+ring/2)-p.labelGap,style.text,canvas);
          canvas.restore();
        };
        if (showLabel) label(ctx);
        mark.hover = canvas => {
          f.paintHover(canvas, path, color);
          if (showLabel) label(canvas);
        };
      } else {
        mark.hover = canvas => f.paint(canvas,shape(p.sliceHoverGrowth),color);
      }
      if (row.children) draw(row.children, start-angle, angle, r+band);
      if (showLabel && !tree) {
        const side = Math.cos(mid) < 0 ? -1 : 1;
        const [u,v] = at(mid,outer + (layer.labelLine?.length ?? p.sliceLabelLength));
        const ys = last.get(side) ?? [];
        if (ys.some(y => Math.abs(y-v) < style.fontSize)) continue;
        ys.push(v); last.set(side,ys);
        const end = u + side*(layer.labelLine?.length2 ?? p.labelGap);
        ctx.beginPath(); ctx.moveTo(...at(mid,outer)); ctx.lineTo(u,v); ctx.lineTo(end,v);
        ctx.strokeStyle = color; ctx.stroke();
        const label = String(layer.label?.formatter ?? '{d}%').replaceAll('{d}',dashboardValue(fraction*100, f.option.maxDecimalPlaces))
          .replaceAll('{a}',layer.name ?? '').replaceAll('{b}',row.name ?? '').replaceAll('{c}',dashboardValue(row.value, f.option.maxDecimalPlaces));
        text(label,end+side*p.labelGap,v,side < 0 ? 'right' : 'left', (side < 0 ? end : f.width-end)-p.labelGap);
      }
    }
  }
  draw(visible,origin,sweep,inner);
  if (tree && state.branches.length) {
    const path = new Path2D();
    path.arc(c.cx,c.cy,Math.max(inner, style.fontSize),0,turn);
    f.paint(ctx,path,style.surface);
    f.target({},path,c.cx,c.cy,style.surface,-1).action = () => state.back(state.branches.length-1);
    text('\u2190',c.cx,c.cy);
  }
}

export function drawPolar(f: Frame) {
  const { ctx, visible, layer, style, option, metrics, text } = f;
  const c = circle(f), { at, cx, cy } = c;
  const radius = f.length(option.polar?.radius, c.size);
  const start = -Number(option.angleAxis?.startAngle ?? 90)*degree;
  const step = turn / visible.length, span = f.length(layer.barWidth,step);
  const max = visible.reduce((n,row) => Math.max(n,Number(row.value)),0);
  const plan = numericTickPlan({ min: 0, max: max || 1 });
  ctx.strokeStyle = style.grid; ctx.lineWidth = metrics.gridStrokeWidth; ctx.setLineDash(metrics.gridDash);
  ctx.beginPath();
  for (const tick of plan.values) {
    const r = tick/plan.max*radius;
    ctx.moveTo(cx+r,cy); ctx.arc(cx,cy,r,0,turn);
  }
  visible.forEach((_,i) => { ctx.moveTo(cx,cy); ctx.lineTo(...at(start+i*step,radius)); });
  ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = style.border; ctx.lineWidth = metrics.axisStrokeWidth;
  ctx.beginPath(); ctx.arc(cx,cy,radius,0,turn); ctx.stroke();
  for (const tick of plan.values) {
    const [x,y] = at(start,tick/plan.max*radius);
    text(dashboardValue(tick, option.maxDecimalPlaces),x-metrics.axisLabelGap,y,'right',radius,style.muted);
  }
  visible.forEach((row,i) => {
    const mid = start + (i+.5)*step, r = Number(row.value)/plan.max*radius*f.progress;
    const path = sector(c,mid-span/2,mid+span/2,0,r,style.markRadius ?? 0);
    const mark = f.target(row,path,...at(mid,r/2));
    f.paint(ctx,path,mark.color,row.itemStyle?.opacity,row.itemStyle);
    mark.hover = canvas => {
      f.paint(canvas,path,row.emphasis?.itemStyle?.color ?? mark.color,1,row.emphasis?.itemStyle);
      canvas.strokeStyle = row.emphasis?.itemStyle?.borderColor ?? mark.color;
      canvas.lineWidth = metrics.markHoverStrokeWidth; canvas.stroke(path);
    };
    const [x,y] = at(mid,radius+metrics.axisLabelGap);
    text(row.name ?? '',x,y+Math.sign(y-cy)*style.fontSize/2,Math.abs(x-cx)<1 ? 'center' : x<cx ? 'right' : 'left',Math.min(x,f.width-x),style.muted);
  });
}

export function drawRadar(f: Frame) {
  const { ctx, layer, style, metrics, text, visible } = f;
  const config = f.option.radar!;
  const { at, size, cx, cy } = circle(f);
  const axes = config.indicator, r = f.length(config.radius,size);
  const vertex = (i: number, radius: number) => at(-turn*(.25+i/axes.length),radius);
  ctx.strokeStyle = style.grid; ctx.lineWidth = metrics.gridStrokeWidth; ctx.setLineDash(metrics.gridDash);
  for (let j = 1; j <= config.splitNumber; j++) {
    const radius = r*j/config.splitNumber;
    if (config.shape === 'circle') {
      ctx.beginPath(); ctx.arc(cx,cy,radius,0,turn); ctx.stroke();
    } else ctx.stroke(polygon(axes.map((_,i) => vertex(i,radius))));
  }
  ctx.setLineDash([]); ctx.lineWidth = metrics.axisStrokeWidth; ctx.strokeStyle = style.border;
  axes.forEach((axis,i) => {
    ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(...vertex(i,r)); ctx.stroke();
    const [x,y] = vertex(i,r + style.fontSize + metrics.axisStrokeWidth);
    text(axis.name,x,y+(Math.abs(x-cx) < 1 ? Math.sign(y-cy)*style.fontSize/2 : 0),Math.abs(x-cx) < 1 ? 'center' : x < cx ? 'right' : 'left',Math.min(x,f.width-x),style.muted);
  });
  ctx.setLineDash([]);
  for (const row of visible) {
    const values = row.value as number[];
    const vertices = axes.map(({ min = 0, max },i) => vertex(i,r*f.progress*(values[i]!-min)/(max-min)));
    const path = polygon(vertices);
    const mark = f.target(row,path,...vertices[0]!);
    f.paint(ctx,path,mark.color,layer.areaStyle?.opacity);
    function outline(canvas: CanvasRenderingContext2D, growth: number) {
      canvas.strokeStyle = canvas.fillStyle = mark.color;
      canvas.lineWidth = (layer.lineStyle?.width ?? metrics.lineWidth) + growth;
      canvas.stroke(path);
      for (const point of vertices) {
        canvas.beginPath(); canvas.arc(...point,Number(layer.symbolSize)/2+growth,0,turn); canvas.fill();
      }
    }
    outline(ctx,0);
    mark.hover = canvas => outline(canvas,0);
  }
}

export function drawGauge(f: Frame) {
  const { ctx, layer, p, metrics, style, text } = f;
  const row = f.visible[0];
  if (!row) return;
  const { cx, cy, size, at } = circle(f,f.h*p.gaugeCenterY);
  const min = Number(layer.min), max = Number(layer.max);
  const value = f.progress === 1 ? Number(row.value) : min + (Number(row.value) - min)*f.progress;
  const start = turn*.375, span = turn*.75, angle = start+span*(value-min)/(max-min);
  const radius = f.length(layer.radius,size), width = p.gaugeTrackWidth;
  const arcs = [[start + span, style.grid], [angle, style.accent]] as const;
  function strokeArc(canvas: CanvasRenderingContext2D, end: number, color: string, strokeWidth: number) {
    canvas.beginPath();
    canvas.arc(cx, cy, Math.max(0, radius - width / 2), start, end);
    canvas.lineCap = 'round';
    canvas.lineWidth = strokeWidth;
    canvas.strokeStyle = color;
    canvas.stroke();
  }
  for (const [end, color] of arcs) strokeArc(ctx, end, color, width);
  const divisions = Number(layer.splitNumber);
  ctx.strokeStyle = style.border; ctx.lineWidth = metrics.axisStrokeWidth;
  for (let i=0; i<=divisions; i++) {
    const theta = start+span*i/divisions, r = radius-width-metrics.axisLabelGap;
    ctx.beginPath(); ctx.moveTo(...at(theta,r)); ctx.lineTo(...at(theta,r-style.fontSize*.7)); ctx.stroke();
    const [x,y] = at(theta, r - metrics.axisLabelGap);
    const align = Math.abs(x-cx) < 1 ? 'center' : x < cx ? 'left' : 'right';
    const offset = Math.abs(Math.sin(theta)) > .8 ? Math.sign(cy-y)*style.fontSize/2 : 0;
    text(dashboardValue(min+(max-min)*i/divisions, f.option.maxDecimalPlaces),x,y+offset,align,radius,style.muted);
  }
  const path = sector(circle(f,cy),start,start+span,Math.max(0,radius-width),radius,0);
  let needle: Path2D | undefined;
  if (layer.pointer?.show) {
    needle = polygon([at(angle,radius*p.gaugeNeedleLength),at(angle+turn/4,p.gaugeNeedleWidth),
      at(angle+turn/2,2*p.gaugeNeedleWidth),at(angle-turn/4,p.gaugeNeedleWidth)]);
    ctx.fillStyle = style.accent; ctx.fill(needle); path.addPath(needle);
  }
  text(row.name ?? '',cx,cy+radius*p.gaugeTitleOffset,'center',radius,style.muted);
  ctx.font = 'bold '+style.fontSize*p.gaugeValueScale+'px '+style.fontFamily;
  const target = f.targetSeries?.[f.seriesIndex]?.data?.[0];
  const label = (f.progress < 1 || target != null) && Number.isInteger(datum(target ?? row).value) ? Math.round(value) : value;
  const digits = f.option.maxDecimalPlaces;
  text(layer.detail?.formatter?.(label, digits) ?? dashboardValue(label, digits),cx,cy+radius*p.gaugeValueOffset);
  const mark = f.target(row,path,...at(angle,radius-width/2),style.accent);
  mark.hover = canvas => {
    const paint = (color: string) => markPaint(color, style.background, true, metrics, style.markWeights);
    const resolve = (color: string) => style.resolveColor?.(color) ?? color;
    for (const [end, color] of arcs) {
      const { fillColor, strokeColor, strokeWidth } = paint(color);
      const fillWidth = width - 2 * strokeWidth;
      strokeArc(canvas, end, resolve(strokeWidth > 0 ? strokeColor : fillColor), width);
      if (strokeWidth > 0 && fillWidth > 0) strokeArc(canvas, end, resolve(fillColor), fillWidth);
    }
    if (needle) {
      const { fillColor, strokeColor, strokeWidth } = paint(style.accent);
      canvas.fillStyle = resolve(fillColor);
      canvas.fill(needle);
      if (strokeWidth > 0) {
        canvas.clip(needle);
        canvas.lineWidth = 2 * strokeWidth;
        canvas.strokeStyle = resolve(strokeColor);
        canvas.stroke(needle);
      }
    }
  };
}
