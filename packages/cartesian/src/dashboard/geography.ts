/** Connects composition, model, and map for geography. */

import { ChartColorScale } from '@fae-suite/charts-core';
import type { Frame } from './composition.js';
import type { Point } from './model.js';
import { dashboardMap } from './map.js';
import { dashboardValue } from './format.js';
import { polygon } from './paint.js';

function extent(points: number[][]) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const [x,y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    left = Math.min(left,x!); right = Math.max(right,x!);
    top = Math.min(top,y!); bottom = Math.max(bottom,y!);
  }
  return { cx: (left+right)/2, cy: (top+bottom)/2, w: right-left, h: bottom-top };
}

function centroid(rings: Point[][], box: ReturnType<typeof extent>): Point {
  let largest = 0, center: Point = [box.cx,box.cy];
  for (const ring of rings) {
    let area = 0, x = 0, y = 0;
    for (let i = 0; i < ring.length; i++) {
      const [a,b] = ring[i]!, [u,v] = ring[(i+1)%ring.length]!;
      const weight = a*v-b*u;
      area += weight; x += (a+u)*weight; y += (b+v)*weight;
    }
    if (Math.abs(area) > largest) {
      center = [x/(3*area),y/(3*area)];
      largest = Math.abs(area);
    }
  }
  return center;
}

export function drawMap(f: Frame) {
  const { layer, option, state, style, ctx, project, width, height, p, metrics } = f;
  const map = dashboardMap(String(layer.map));
  const legend = option.visualMap;
  if (!map?.features.length || !legend) return;
  const regions = map.features.map(({ properties, geometry }) => ({
    name: String(properties[String(layer.nameProperty)]),
    rings: geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat(),
  }));
  const bounds = extent(regions.flatMap(r => r.rings.flat()));
  if (!(bounds.w > 0 && bounds.h > 0)) return;
  const size = f.length(layer.layoutSize,Math.min(width,height));
  const scale = size/Math.max(bounds.w*.75,bounds.h);
  const [x,y] = layer.layoutCenter as string[];
  const cx = f.length(x,width), cy = f.length(y,height);
  const point = ([lon,lat]: number[]): Point => [project('x',(cx+(lon!-bounds.cx)*scale*.75)/width),
    project('y',(cy-(lat!-bounds.cy)*scale)/height)];
  const min = legend.min!, max = legend.max!, colors = legend.inRange!.color;
  const ramp = new ChartColorScale({ min,max,colors },style.resolveColor);
  const range = state.range ?? [min,max];
  const w = Math.min(width*.8,p.mapScaleWidth), h = p.mapScaleHeight;
  const left = (width-w)/2, top = height-f.length(legend.bottom,height)-h-style.fontSize-metrics.axisLabelGap/2-metrics.axisStrokeWidth;
  const position = (n: number) => left+w*(Math.min(max,Math.max(min,n))-min)/(max-min);
  function indicator(canvas: CanvasRenderingContext2D, value: number) {
    const x = position(value);
    canvas.beginPath(); canvas.arc(x,top+h/2,h/4,0,2*Math.PI);
    canvas.fillStyle = ramp.color(value); canvas.fill();
    canvas.strokeStyle = style.background; canvas.lineWidth = metrics.markHoverStrokeWidth; canvas.stroke();
    canvas.font = style.fontSize+'px '+style.fontFamily;
    canvas.textAlign = 'center'; canvas.fillStyle = style.text;
    canvas.fillText(dashboardValue(value, f.option.maxDecimalPlaces),x,top-style.fontSize-metrics.axisLabelGap/2);
  }
  const rows = new Map(f.visible.map(row => [row.name,row]));
  for (const { name,rings } of regions) {
    const row = rows.get(name), value = Number(row?.value);
    const path = new Path2D(), projected = rings.map(ring => ring.map(point));
    for (const ring of projected) path.addPath(polygon(ring));
    const box = extent(projected.flat());
    if (!(box.w > 0)) continue;
    const center = centroid(projected,box);
    const fill = value >= range[0] && value <= range[1] ? ramp.color(value) : style.surface;
    function paint(canvas: CanvasRenderingContext2D, color: string) {
      f.paint(canvas,path,color);
      if (layer.label?.show) {
        canvas.fillStyle = style.text; canvas.textAlign = 'center'; canvas.textBaseline = 'middle';
        canvas.font = style.fontSize+'px '+style.fontFamily;
        if (canvas.measureText(name).width <= box.w) canvas.fillText(name,...center);
      }
    }
    if (f.progress < 1) {
      ctx.save();
      ctx.translate(...center);
      ctx.scale(f.progress, f.progress);
      ctx.translate(-center[0], -center[1]);
    }
    paint(ctx,fill);
    if (f.progress < 1) ctx.restore();
    if (row) f.target(row,path,...center,fill).hover = canvas => {
      paint(canvas,style.positive);
      if (legend.show) indicator(canvas,value);
    };
  }
  if (!legend.show) return;
  const gradient = ctx.createLinearGradient(left,top,left+w,top);
  colors.forEach((color,i) => gradient.addColorStop(i/(colors.length-1),color));
  ctx.fillStyle = style.surface; ctx.fillRect(left,top,w,h);
  ctx.fillStyle = gradient; ctx.fillRect(position(range[0]),top,position(range[1])-position(range[0]),h);
  for (const i of [0,1] as const) {
    const value = range[i], x = position(value);
    const path = new Path2D();
    path.roundRect(x-p.labelGap,top-p.labelGap/2,2*p.labelGap,h+p.labelGap,p.labelGap);
    ctx.fillStyle = ramp.color(value); ctx.fill(path); ctx.strokeStyle = style.text; ctx.stroke(path);
    f.text(dashboardValue(value, f.option.maxDecimalPlaces),x,top-style.fontSize-metrics.axisLabelGap/2,'center',w/2,style.muted);
    const mark = f.target({},path,x,top+h/2,style.surface,-1);
    mark.drag = px => {
      const n = min+(px-left)/w*(max-min);
      state.filter(i ? [range[0],Math.min(max,Math.max(range[0],n))] : [Math.max(min,Math.min(range[1],n)),range[1]]);
    };
  }
}
