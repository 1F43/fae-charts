/** Provides funnel, sankey, and vertical for flow. */

import { flowLevels } from './flowLevels.js';
import { roundedPolygon } from '@fae-suite/charts-core';
import type { Frame } from './composition.js';
import type { Datum, Point } from './model.js';
import { polygon, type Mark } from './paint.js';

export function drawFunnel(f: Frame) {
  const { ctx, layer, visible, style, text, p } = f;
  const vertical = layer.orient === 'vertical';
  if (layer.sort !== 'none') visible.sort((a,b) => (Number(a.value)-Number(b.value))*(layer.sort === 'ascending' ? 1 : -1));
  const gap = Number(layer.gap ?? 0);
  const step = ((vertical ? f.h : f.w)+gap)/visible.length;
  const half = (i: number) => (vertical ? f.w : f.h)*Number(visible[i]?.value ?? 0)/Number(layer.max)/2;
  const point = (u: number,v: number) => vertical ? { x: f.left+f.w/2+v, y: f.top+u } : { x: f.left+u, y: f.top+f.h/2-v };
  visible.forEach((row,i) => {
    const start = step*i, end = Math.max(start,start+step-gap);
    const a = half(i)*f.progress, b = half(i+1)*f.progress;
    const corners = [point(start,-a),point(start,a),point(end,b),point(end,-b)];
    if (!b) corners.pop();
    const path = polygon(roundedPolygon(corners,style.markRadius ?? 0).map(({x,y}) => [x,y]));
    const mid = (start+end)/2, center = point(mid,0);
    const mark = f.target(row,path,center.x,center.y);
    f.paint(ctx,path,mark.color,layer.itemStyle?.opacity);
    mark.hover = canvas => f.paint(canvas,path,mark.color,layer.emphasis?.itemStyle?.opacity);
    if (!layer.label?.show) return;
    const line = Number(layer.label.lineHeight);
    if (vertical && step < 2*line && i % Math.ceil(2*line/step)) return;
    const edge = point(mid,(a+b)/2), tip = point(mid,(a+b)/2 + (layer.labelLine?.length ?? 0));
    ctx.beginPath(); ctx.moveTo(edge.x,edge.y); ctx.lineTo(tip.x,tip.y); ctx.strokeStyle = style.muted; ctx.stroke();
    const label = typeof layer.label.formatter === 'function' ? layer.label.formatter(row) : row.name ?? '';
    label.split('\n').forEach((s,j) => text(s, tip.x+(vertical ? p.labelGap + f.metrics.axisStrokeWidth : 0),
      tip.y+(j-(vertical ? .5 : 1.5))*line,vertical ? 'left' : 'center',vertical ? f.width-tip.x-p.labelGap : step-gap,style.muted));
  });
}

interface Node {
  row: Datum;
  incoming: Edge[];
  outgoing: Edge[];
  level: number;
  weight: number;
  order: number;
  u: number;
  v: number;
}
interface Edge {
  from: Node;
  to: Node;
  value: number;
  start: number;
  end: number;
}

function arrange(f: Frame, length: number, breadth: number, thickness: number) {
  const nodes = new Map<string, Node>();
  const links = f.layer.links ?? [];
  const levels = f.visible.some(row => row.depth == null || !Number.isInteger(row.depth) || row.depth < 0 || row.depth >= f.visible.length)
    ? flowLevels(f.visible.map(row => ({ name: row.name! })), links, f.layer.nodeAlign ?? 'justify').depths : undefined;
  for (const row of f.visible) nodes.set(row.name!, { row, incoming: [], outgoing: [], level: levels?.get(row.name!) ?? row.depth!, weight: 0, order: nodes.size, u: 0, v: 0 });
  const edges: Edge[] = [];
  for (const {source,target,value} of links) {
    const from = nodes.get(source), to = nodes.get(target);
    if (!from || !to) continue;
    const edge = { from,to,value,start: 0,end: 0 };
    edges.push(edge); from.outgoing.push(edge); to.incoming.push(edge);
  }
  const sum = (list: Edge[]) => list.reduce((n,e) => n+e.value,0);
  let last = 0;
  for (const node of nodes.values()) {
    node.weight = Math.max(sum(node.outgoing),sum(node.incoming));
    last = Math.max(last,node.level);
  }
  const columns = Array.from({ length: last+1 }, () => [] as Node[]);
  for (const node of nodes.values()) columns[node.level]!.push(node);
  const gap = Math.min(Number(f.layer.nodeGap),breadth/columns.reduce((n,c) => Math.max(n,c.length),1));
  const total = (column: Node[]) => column.reduce((s,node) => s+node.weight,0);
  const unit = columns.reduce((limit,c) => Math.min(limit,(breadth-gap*(c.length-1))/(total(c) || 1)),breadth);
  for (const column of columns.reverse()) {
    for (const n of column) if (n.outgoing.length)
      n.order = n.outgoing.reduce((s,e) => s+e.to.order,0)/n.outgoing.length;
    column.sort((a,b) => a.order-b.order);
    let offset = breadth-total(column)*unit-gap*(column.length-1);
    column.forEach((node,i) => {
      node.order = i;
      const pos = f.state.positions.get(node.row.name!);
      node.u = pos ? pos[0]*length : (length-thickness)*node.level/(last || 1);
      node.v = pos ? pos[1]*breadth : offset;
      offset += unit*node.weight+gap;
    });
  }
  for (const n of nodes.values()) {
    let start = n.v, end = n.v;
    for (const e of n.outgoing.sort((a,b) => a.to.v-b.to.v)) { e.start = start; start += unit*e.value; }
    for (const e of n.incoming.sort((a,b) => a.from.v-b.from.v)) { e.end = end; end += unit*e.value; }
  }
  return { nodes, edges, unit };
}

export function drawSankey(f: Frame) {
  const { layer, ctx, state, style, p, project } = f;
  const vertical = layer.orient === 'vertical';
  const length = vertical ? f.h : f.w, breadth = vertical ? f.w : f.h;
  if (!length || !breadth) return;
  const thickness = Math.min(length,Number(layer.nodeWidth));
  const { nodes,edges,unit } = arrange(f,length,breadth,thickness);
  const point = (u: number, v: number): Point => vertical
    ? [project('x',v/breadth),project('y',u/length)] : [project('x',u/length),project('y',v/breadth)];
  if (f.progress < 1) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, f.width * (vertical ? 1 : f.progress), f.height * (vertical ? f.progress : 1));
    ctx.clip();
  }
  const ribbons = new Map<Edge, Mark>();
  for (const edge of edges) {
    const { from,to,start,end,value } = edge;
    const u = from.u+thickness, v = to.u, mid = (u+v)/2, size = value*unit;
    const path = new Path2D();
    path.moveTo(...point(u,start));
    path.bezierCurveTo(...point(mid,start),...point(mid,end),...point(v,end));
    path.lineTo(...point(v,end+size));
    path.bezierCurveTo(...point(mid,end+size),...point(mid,start+size),...point(u,start+size));
    path.closePath();
    const gradient = ctx.createLinearGradient(...point(u,start),...point(v,end));
    gradient.addColorStop(0,f.color(from.row)); gradient.addColorStop(1,f.color(to.row));
    const source = from.row.name!, target = to.row.name!;
    const mark = f.target({ name: source+' \u2192 '+target,value },path,...point(mid,(start+end+size)/2),f.color(from.row));
    mark.link = { source,target };
    const opacity = Number(layer.lineStyle?.opacity ?? p.flowOpacity);
    ctx.globalAlpha = opacity; ctx.fillStyle = gradient; ctx.fill(path); ctx.globalAlpha = 1;
    mark.hover = canvas => {
      canvas.save(); canvas.globalAlpha *= Math.max(0,(p.flowHoverOpacity-opacity)/(1-opacity || 1));
      canvas.fillStyle = gradient; canvas.fill(path); canvas.restore();
    };
    ribbons.set(edge,mark);
  }
  if (f.progress < 1) ctx.restore();
  for (const [name,n] of nodes) {
    const [x,y] = point(n.u,n.v), [right,bottom] = point(n.u+thickness,n.v+n.weight*unit);
    const cx = (x+right)/2, cy = (y+bottom)/2;
    const path = new Path2D(); path.roundRect(x,y,right-x,bottom-y,style.markRadius ?? 0);
    const mark = f.target(n.row,path,cx,cy);
    mark.row = { ...n.row,value:n.weight };
    f.paint(ctx,path,mark.color);
    mark.hover = canvas => {
      for (const edge of [...n.incoming,...n.outgoing]) ribbons.get(edge)?.hover?.(canvas);
    };
    if (layer.draggable) mark.drag = (px,py) => {
      const u = (vertical ? py : px) - (vertical ? cy : cx);
      const v = (vertical ? px : py) - (vertical ? cx : cy);
      const [du,dv] = point(length,breadth), [ox,oy] = point(0,0);
      state.move(name,[Math.max(0,Math.min(1-thickness/length,n.u/length+u/(vertical ? dv-oy : du-ox))),
        Math.max(0,Math.min(1-n.weight*unit/breadth,n.v/breadth+v/(vertical ? du-ox : dv-oy)))]);
    };
    if (layer.label?.show) f.text(name,vertical ? cx : right+p.labelGap+f.metrics.axisStrokeWidth,cy,vertical ? 'center' : 'left',
      vertical ? right-x : f.width-right-p.labelGap);
  }
}
