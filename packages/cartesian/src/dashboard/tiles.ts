/** Connects paint, composition, and model for tiles. */

import { brighter } from './paint.js';
import type { Frame } from './composition.js';
import type { Datum } from './model.js';

interface Rect { x: number; y: number; w: number; h: number }

function partition(rows: Datum[], { x,y,w,h }: Rect, place: (row: Datum, box: Rect) => void) {
  const sorted = rows.filter(row => Number(row.value)>0).sort((a,b) => Number(b.value)-Number(a.value));
  const scale = w*h/sorted.reduce((total,row) => total+Number(row.value),0);
  const areas = sorted.map(row => scale*Number(row.value));
  let i = 0;
  while (i < sorted.length && w > 0 && h > 0) {
    const vertical = w >= h;
    const span = Math.min(w,h);
    let end = i, sum = 0, best = Infinity;
    while (end < areas.length) {
      const area = sum+areas[end]!;
      const ratio = area*area/(span*span*((1+Math.sqrt(5))/2));
      const worst = Math.max(areas[i]!/ratio,ratio/areas[end]!);
      if (worst > best) break;
      best = worst; sum = area; end++;
    }
    const thickness = sum/span;
    let offset = 0;
    for (; i<end; i++) {
      const length = areas[i]!/thickness;
      place(sorted[i]!,vertical ? { x,y:y+offset,w:thickness,h:length } : { x:x+offset,y,w:length,h:thickness });
      offset += length;
    }
    if (vertical) { x += thickness; w -= thickness; }
    else { y += thickness; h -= thickness; }
  }
}

export function drawTiles(f: Frame) {
  const { layer, ctx, style, state, project, p } = f;
  const border = Number(layer.itemStyle?.borderWidth ?? 0);
  const gap = Number(layer.itemStyle?.gapWidth ?? f.metrics.axisLabelGap);
  const inset = gap ? border/2 : 0;
  const lineHeight = Math.ceil(style.fontSize*p.labelLineHeight);
  const line = layer.label?.show ? lineHeight + f.metrics.axisStrokeWidth : 0;
  const edge = border - gap/2;
  const header = line - gap/2;
  const root = state.branches.at(-1)?.name ?? layer.name ?? '';
  function draw(rows: Datum[], box: Rect, level: number, parent?: Path2D) {
    partition(rows,box,(row,rect) => {
      const x = rect.x+gap/2, y = rect.y+gap/2, w = rect.w-gap, h = rect.h-gap;
      if (w <= 0 || h <= 0) return;
      const path = new Path2D();
      const group = row.children && level < Number(layer.leafDepth ?? Infinity) && h > line+gap && w > gap;
      const t = group ? 1 : f.progress;
      const stroke = group ? 0 : Math.min(inset, w/2, h/2);
      const tileWidth = (w-2*stroke)*t, tileHeight = (h-2*stroke)*t;
      path.roundRect(x + (w-tileWidth)/2, y + (h-tileHeight)/2, tileWidth, tileHeight, style.markRadius ?? 0);
      parent?.addPath(path);
      const mark = f.target(row,path,x+w/2,y+h/2);
      if (stroke) {
        const hit = new Path2D();
        hit.rect(x+border, y+border, Math.max(0, w-2*border), Math.max(0, h-2*border));
        mark.path = hit;
      }
      f.paint(ctx,path,group ? style.background : mark.color);
      const label = (canvas: CanvasRenderingContext2D) => {
        if (line && h*t >= style.fontSize) f.text(row.name ?? '', group ? x+border+gap : mark.x,
          group ? y+line/2 : mark.y, group ? 'left' : 'center', w*t-2*gap, style.text, canvas);
      };
      label(ctx);
      if (group) {
        const surround = new Path2D(path);
        draw(row.children!,{ x:x+edge, y:y+header, w:w-2*edge, h:h-header-edge },level+1,surround);
        mark.hover = canvas => {
          canvas.fillStyle = brighter(style.background,p.areaHoverBrightness);
          canvas.fill(surround,'evenodd');
          canvas.font = style.fontSize + 'px ' + style.fontFamily;
          label(canvas);
        };
      } else {
        mark.hover = canvas => {
          f.paintHover(canvas, path, mark.color);
          canvas.font = style.fontSize + 'px ' + style.fontFamily;
          label(canvas);
        };
      }
    });
  }
  const x = project('x',0), y = project('y',0), w = project('x',1)-x, h = project('y',1)-y;
  if (line) f.text(root,x+gap+border,y+line/2,'left',w-2*gap);
  draw(f.visible,{ x:x+edge,y:y+header,w:w-2*edge,h:h-header-edge },1);
  if (!layer.nodeClick) return;
  const path = [layer.name ?? '',...state.branches.map(row => row.name ?? '')];
  const sizes = path.map(name => Math.min(f.width/path.length,ctx.measureText(name).width+p.labelGap));
  let left = (f.width-sizes.reduce((a,b) => a+b,0))/2;
  const height = Math.round(style.fontSize*p.labelLineHeight+p.labelGap);
  const top = f.height-height-2*f.metrics.axisLabelGap;
  path.forEach((name,i) => {
    const width = sizes[i]!, box = new Path2D();
    box.rect(left,top,width,height);
    ctx.fillStyle = style.surface; ctx.fill(box); ctx.strokeStyle = style.border; ctx.stroke(box);
    const cx = left+width/2, cy = top+height/2;
    f.text(name,cx,cy,'center',width-p.labelGap);
    f.target({},box,cx,cy,style.surface,-1).action = () => state.back(i);
    left += width;
  });
}
