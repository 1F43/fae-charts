/** Manages pointer gestures, pointer movement, and click actions for surface. */

import { ChartMotion, presentationOf, PointIndex, type ChartWindows } from '@fae-suite/charts-core';
import { findNearestNumericIndex } from '../cartesian/CartesianData.js';
import type { DashboardStyle } from './style.js';
import { dashboardTheme } from './theme.js';
import { datum, type DashboardOption, type Datum, type Point, type Series } from './model.js';
import { dashboardTransition, denseSeries } from './transition.js';
import { layout, type Plot } from './plot.js';
import { paintPlot, type Mark, type Scene } from './paint.js';
import { paintComposition } from './composition.js';

type Target = { seriesIndex: number; dataIndex?: number };
type Action = ({ type: 'highlight' | 'downplay' | 'showTip' } & Target)
  | { type: 'hideTip' } | { type: 'legendSelect' | 'legendUnSelect' | 'legendToggleSelect'; name: string };
type Events = {
  click: Required<Target> & Datum;
  finished: undefined;
  rendered: undefined;
  legendselectchanged: { selected: Record<string, boolean> };
  focus: Mark | undefined;
};
type Listeners = { [K in keyof Events]: Set<(event: Events[K]) => void> };

export class DashboardSurface {
  readonly viewport: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly listeners: Listeners = { click: new Set(), finished: new Set(), rendered: new Set(), legendselectchanged: new Set(), focus: new Set() };
  private option: DashboardOption = {};
  private shown?: Series[];
  private themeStyle?: DashboardStyle;
  private theme?: ReturnType<typeof dashboardTheme>;
  private windows: ChartWindows = { x: { min: 0, max: 100 }, y: { min: 0, max: 100 } };
  private closed = false;
  private frame?: number;
  private readonly motion: ChartMotion;
  emphasizeAreas?: (hover: boolean) => void;
  private width = 0;
  private height = 0;
  private readonly seriesColors: string[] = [];
  private active?: { series: number; indices?: Set<number> };
  private readonly branches: Datum[] = [];
  private readonly positions = new Map<string, Point>();
  private filter?: Point;
  private drag?: { start: Point; mark: Mark; moved: boolean };
  private pointIndex?: PointIndex | null;
  private axisIndex?: { positions: Float64Array; groups: Map<number, Mark[]> };
  plot?: Plot;
  marks: Mark[] = [];

  constructor(private host: HTMLElement, private style: () => DashboardStyle, private ratio?: number) {
    const doc = host.ownerDocument;
    this.viewport = doc.createElement('div');
    this.viewport.dataset.dashboard = '';
    this.viewport.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden';
    this.canvas = doc.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.motion = new ChartMotion(this.canvas);
    this.viewport.append(this.canvas);
    host.append(this.viewport);
    const canvas = this.canvas;
    canvas.addEventListener('pointerdown', e => {
      this.cancelTransition();
      if (e.button || this.viewport.hasAttribute('data-chart-drawing')) return;
      const mark = this.pick(e.offsetX, e.offsetY);
      if (!mark?.drag) return;
      this.drag = { start: [e.offsetX, e.offsetY], mark, moved: false };
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
    });
    canvas.addEventListener('pointermove', e => {
      const drag = this.drag;
      if (!drag) return;
      if (Math.hypot(e.offsetX - drag.start[0], e.offsetY - drag.start[1]) > 2) drag.moved = true;
      if (drag.moved) drag.mark.drag?.(e.offsetX, e.offsetY);
      e.stopPropagation();
    });
    let dragged = false;
    canvas.addEventListener('pointerup', () => { dragged = this.drag?.moved ?? false; this.drag = undefined; });
    canvas.addEventListener('pointercancel', () => { this.drag = undefined; });
    canvas.addEventListener('click', event => {
      if (dragged || this.viewport.hasAttribute('data-chart-drawing')) return;
      const hit = this.pick(event.offsetX, event.offsetY);
      if (hit) {
        const { row, seriesIndex, dataIndex } = hit;
        if (dataIndex >= 0) this.emit('click', { ...row, seriesIndex, dataIndex });
        if (hit.action) { hit.action(); return; }
        if (row.children?.length && this.getOption().series[seriesIndex]?.nodeClick) {
          this.branches.push(row); this.draw(true);
        }
      } else if (this.branches.pop()) this.draw(true);
    });
  }
  getDom() { return this.host; }
  getWidth() { return this.width; }
  getHeight() { return this.height; }
  isDisposed() { return this.closed; }
  on<K extends keyof Events>(key: K, handler: (event: Events[K]) => void) { this.listeners[key].add(handler); }
  off<K extends keyof Events>(key: K, handler: (event: Events[K]) => void) { this.listeners[key].delete(handler); }
  private emit<K extends keyof Events>(key: K, event: Events[K]) {
    for (const handler of this.listeners[key]) handler(event);
  }
  get axisTooltip() {
    const { tooltip, series } = this.option;
    return tooltip?.trigger === 'axis' || !tooltip?.trigger && (Array.isArray(series) ? series.some(s => s.type === 'line') : series?.type === 'line');
  }
  getOption() {
    const { series, legend, tooltip } = this.option;
    const style = this.style();
    if (style !== this.themeStyle) { this.themeStyle = style; this.theme = dashboardTheme(style); }
    const theme = this.theme!;
    return { ...this.option, textStyle: theme.textStyle, series: Array.isArray(series) ? series : series ? [series] : [],
      legend: legend ? [legend] : [], tooltip: [{ ...theme.tooltip, ...tooltip }] };
  }
  cancelTransition() { this.motion.finish(); }
  setOption(next: DashboardOption, update: { notMerge?: boolean; animate?: boolean; dataChanged?: boolean } = {}) {
    const previous = this.shown;
    this.option = update.notMerge ? next : { ...this.option, ...next };
    const dataChanged = update.dataChanged ?? (!!update.notMerge || !!next.series);
    if (dataChanged) {
      this.branches.length = 0;
      this.positions.clear();
      this.filter = undefined;
    }
    this.active = undefined;
    if (next.aria?.label?.description) this.host.setAttribute('aria-label', next.aria.label.description);
    this.measure();
    this.draw(update.animate !== false && (!previous || (update.dataChanged ?? !!next.series)), previous);
  }
  setWindows(next: ChartWindows) { this.windows = next; this.draw(); }
  resize() {
    this.measure();
    if (!this.motion.drawing) this.draw();
  }
  private measure() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    if (width !== this.width || height !== this.height) {
      this.width = width;
      this.height = height;
      this.viewport.style.width = width + 'px';
      this.viewport.style.height = height + 'px';
    }
  }
  private draw(animate = false, previous?: Series[]) {
    if (this.closed) return;
    const win = this.host.ownerDocument.defaultView!;
    const ratio = this.ratio ?? win.devicePixelRatio ?? 1;
    const timing = presentationOf(this.style().metrics);
    const duration = animate && this.option.animation !== false
      ? this.plot ? timing.animationUpdateDuration : timing.animationDuration : 0;
    const series = duration ? this.getOption().series : undefined;
    const dense = series && (denseSeries(series) || previous && denseSeries(previous));
    const sample = series && previous && !dense ? dashboardTransition(previous, series) : undefined;
    const resized = series && previous && !sample && (series.length !== previous.length ||
      series.some((layer, i) => layer.data?.length !== previous[i]?.data?.length));
    const reveal = dense || resized ? series[0]?.type === 'scatter' ? 'outward' : 'across' : undefined;
    let plot: Plot | undefined;
    const render = (progress: number) => {
      if (plot && (plot.bounds.width !== this.width || plot.bounds.height !== this.height)) plot = undefined;
      const frame = progress < 1 ? sample?.(progress) : undefined;
      this.paint(this.canvas, ratio, previous ? 1 : progress, plot, frame);
      plot = this.plot;
      this.emit('rendered', undefined);
      if (progress === 1) this.frame ??= win.requestAnimationFrame(() => {
        this.frame = undefined;
        this.emit('finished', undefined);
      });
    };
    if (previous) this.motion.update(sample || reveal ? duration : 0, render, reveal);
    else this.motion.play(duration, render, reveal);
  }
  renderToCanvas({ pixelRatio = 1 } = {}, canvas = this.host.ownerDocument.createElement('canvas')) {
    this.paint(canvas, pixelRatio, 1);
    return canvas;
  }
  private paint(canvas: HTMLCanvasElement, pixelRatio: number, progress: number, cached?: Plot, frame?: Series[]) {
    const { width, height, option } = this;
    const style = this.style();
    const target = Array.isArray(option.series) ? option.series : option.series ? [option.series] : [];
    const series = frame ?? target;
    const w = Math.round(width * pixelRatio), h = Math.round(height * pixelRatio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0,0,w,h);
    ctx.save(); ctx.scale(pixelRatio, pixelRatio);
    ctx.font = style.fontSize + 'px ' + style.fontFamily;
    const plot = cached ?? layout(option, target, style, width, height, this.windows, ctx);
    if (plot.cartesian && (frame || cached && this.shown !== target)) plot.plotRows(series, plot.rows);
    ctx.fillStyle = option.backgroundColor ?? style.background;
    ctx.fillRect(0,0,width,height);
    const palette = option.color ?? style.palette;
    const colors = new Map<string, string>();
    for (const layer of series) if (layer.name && !colors.has(layer.name))
      colors.set(layer.name, palette[colors.size % palette.length] ?? style.accent);
    const scene: Scene = { ctx, progress, targetSeries: frame && target, option, series, style, plot, marks: [],
      color: (si, i) => {
        const layer = series[si]!;
        const row = i == null ? undefined : layer.data?.[i];
        return (row != null && datum(row).itemStyle?.color) || (layer.large && option.color?.[si]) ||
          layer.itemStyle?.color || colors.get(layer.name ?? '') || palette[si % palette.length] || style.accent;
      } };
    if (canvas === this.canvas) series.forEach((_,i) => { this.seriesColors[i] = scene.color(i); });
    const emphasize = plot.cartesian ? paintPlot(scene) : undefined;
    if (canvas === this.canvas) this.emphasizeAreas = emphasize;
    if (!plot.cartesian) series.forEach((layer, i) => paintComposition(scene, layer, i, {
      windows: this.windows, branches: this.branches, positions: this.positions, range: this.filter,
      back: depth => { this.branches.length = depth; this.draw(true); },
      move: (id, point) => { this.positions.set(id, point); this.draw(); },
      filter: range => { this.filter = range; this.draw(); },
    }));
    const active = this.active;
    if (active) for (const mark of scene.marks) {
      if (mark.seriesIndex !== active.series || (active.indices && !active.indices.has(mark.dataIndex))) continue;
      ctx.strokeStyle = style.text; ctx.lineWidth = 2;
      if (mark.path) ctx.stroke(mark.path);
      else { ctx.beginPath(); ctx.arc(mark.x,mark.y,mark.pointRadius ?? 0,0,Math.PI*2); ctx.stroke(); }
    }
    ctx.restore();
    if (canvas === this.canvas) {
      this.shown = series;
      this.plot = plot; this.marks = scene.marks;
      this.pointIndex = this.axisIndex = undefined;
    }
  }
  getDataURL({ type = 'png', pixelRatio }: { type?: string; pixelRatio?: number } = {}) {
    this.motion.finish();
    const canvas = pixelRatio == null ? this.canvas : this.renderToCanvas({ pixelRatio });
    return canvas.toDataURL('image/' + type);
  }
  convertToPixel(_target: { gridIndex: number }, point: (string | number)[]) { return this.plot!.coord(point); }
  getVisual({ seriesIndex, dataIndex }: Target, _key: 'color') {
    if (dataIndex == null) return this.seriesColors[seriesIndex];
    return this.marks.find(m => m.seriesIndex === seriesIndex && m.dataIndex === dataIndex)?.color;
  }
  private groupedMarks() {
    if (!this.axisIndex) {
      const groups = new Map<number,Mark[]>();
      for (const mark of this.marks) {
        const key = this.plot?.horizontal ? mark.y : mark.x;
        const row = groups.get(key);
        if (row) row.push(mark);
        else groups.set(key,[mark]);
      }
      this.axisIndex = { positions: Float64Array.from(groups.keys()).sort(), groups };
    }
    return this.axisIndex;
  }
  axisMarks(mark: Mark) {
    return this.groupedMarks().groups.get(this.plot?.horizontal ? mark.y : mark.x) ?? [mark];
  }
  pick(x: number, y: number, snap = false) {
    this.motion.finish();
    return this.hitTest(x, y, snap);
  }
  hitTest(x: number, y: number, snap = false) {
    const ctx = this.canvas.getContext('2d')!;
    const plot = this.plot;
    if (!plot) return;
    const { left, right, top, bottom } = plot.bounds;
    if (plot.cartesian && (x < left || x > right || y < top || y > bottom)) return;
    if (snap) {
      const { positions, groups } = this.groupedMarks();
      const key = positions[findNearestNumericIndex(positions, plot.horizontal ? y : x)];
      if (key === undefined) return;
      return groups.get(key)!.reduce((a,b) => Math.hypot(a.x-x,a.y-y) < Math.hypot(b.x-x,b.y-y) ? a : b);
    }
    if (this.pointIndex === undefined && this.marks.length >= 512) {
      this.pointIndex = null;
      if (this.marks.every(mark => mark.pointRadius != null)) {
        const index = this.pointIndex = new PointIndex();
        this.marks.forEach((m,i) => index.add(i,m.x,m.y,m.pointRadius!));
      }
    }
    const nearby = this.pointIndex?.nearby(x,y);
    let topmost = -1;
    for (let i = (nearby?.length ?? this.marks.length) - 1; i >= 0; i--) {
      const index = nearby ? nearby[i]! : i;
      const mark = this.marks[index]!;
      const dx = mark.x - x, dy = mark.y - y;
      if (mark.pointRadius != null) {
        if (dx*dx + dy*dy > mark.pointRadius ** 2) continue;
        if (!nearby) return mark;
        topmost = Math.max(topmost,index);
      } else if (mark.path && (ctx.isPointInPath(mark.path, x, y, 'evenodd') || ctx.isPointInStroke(mark.path, x, y))) return mark;
    }
    return this.marks[topmost];
  }
  highlight(series: number, indices?: number[]) {
    this.active = indices?.length === 0 ? undefined : { series, indices: indices && new Set(indices) };
    this.draw();
  }
  dispatchAction(action: Action) {
    if (this.closed) return;
    if ('name' in action) {
      const legend = this.option.legend ??= {};
      const selected = legend.selected = { ...legend.selected };
      selected[action.name] = action.type === 'legendToggleSelect' ? selected[action.name] === false : action.type === 'legendSelect';
      this.draw(true); this.emit('legendselectchanged', { selected });
    } else if (action.type === 'hideTip') this.emit('focus', undefined);
    else if (action.type === 'showTip') this.emit('focus', this.marks.find(m => m.seriesIndex === action.seriesIndex && m.dataIndex === action.dataIndex));
    else this.highlight(action.seriesIndex, action.type === 'downplay' ? [] : action.dataIndex == null ? undefined : [action.dataIndex]);
  }
  dispose() {
    this.closed = true;
    this.motion.cancel();
    this.emphasizeAreas = undefined;
    if (this.frame != null) this.host.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    for (const set of Object.values(this.listeners)) set.clear();
    this.axisIndex = this.pointIndex = undefined;
    this.shown = undefined;
    this.viewport.remove(); this.marks = []; this.plot = undefined;
  }
}
