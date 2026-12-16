/** Manages pointer gestures and pointer movement for interaction tools. */

import type { RenderContext } from '../rendering/RenderContext.js';
import type { PlotBounds } from '../rendering/axisBadge.js';
import type { AxisDomain } from './navigation.js';
import { Canvas2DRenderContext } from '../canvas/Canvas2DRenderContext.js';
import { canvasColors, chartAppearanceKeys, readGestureAppearance } from '../theme/appearance.js';

export type ChartDragMode = 'pan' | 'box-zoom' | 'brush' | 'lasso';
export interface ChartSelectionItem { seriesId: string; dataIndex: number; datum: unknown }
export type ChartSelection = readonly ChartSelectionItem[];
export type ChartSelectionIndex = ReadonlyMap<string, ReadonlySet<number>>;

export function indexChartSelection(items: ChartSelection): ChartSelectionIndex {
  const index = new Map<string, Set<number>>();
  for (const { seriesId, dataIndex } of items) {
    let indices = index.get(seriesId);
    if (!indices) index.set(seriesId, indices = new Set());
    indices.add(dataIndex);
  }
  return index;
}

export interface ChartRange {
  /** Visible horizontal window as percentages of the available data domain. */
  start: number;
  end: number;
  overview: readonly number[];
  minimumSpan?: number;
}

export interface ChartInteractionTools {
  readonly modes: readonly ChartDragMode[];
  setMode(mode: ChartDragMode): void;
  getSelection(): ChartSelection;
  setSelection(items: ChartSelection): void;
  clearSelection(): void;
  subscribeSelection(listener: (selection: ChartSelection) => void): () => void;
  getRange(): ChartRange | null;
  setRange(start: number, end: number): void;
  subscribeRange(listener: () => void): () => void;
}

export type ChartPoint = { x: number; y: number };
export type ChartRegion = Pick<PlotBounds, 'left' | 'right' | 'top' | 'bottom'>;
export type SelectionVisitor = (x: number, y: number, seriesId: string, index: number, datum: unknown) => void;

export interface ChartToolTarget {
  bounds(): ChartRegion | null;
  enabled?(): boolean;
  zoom?(region: ChartRegion): void;
  visit?(region: ChartRegion, visitor: SelectionVisitor): void;
  highlight?(selection: ChartSelection, indices: ChartSelectionIndex): boolean;
  start?(): void;
  range?: {
    read(): ChartRange | null;
    write(start: number, end: number): void;
    subscribe(listener: () => void): () => void;
  };
}

const idle = () => {};
const minGestureSize = 5;
const fillColor = `var(${chartAppearanceKeys.gestureFill}, color-mix(in srgb, ${canvasColors.accent} 17%, transparent))`;
const strokeColor = `var(${chartAppearanceKeys.gestureStroke}, ${canvasColors.accent})`;
const ringColor = `var(${chartAppearanceKeys.selectionRing}, ${canvasColors.text})`;
const regionBetween = (a: ChartPoint, b: ChartPoint): ChartRegion => ({
  left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y),
});
const contains = ({ left, top, right, bottom }: ChartRegion, x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;

export function drawGestureBox(context: Pick<RenderContext, 'drawRoundedRect'>, start: ChartPoint, end: ChartPoint,
  { radius, strokeWidth }: Pick<ReturnType<typeof readGestureAppearance>, 'radius' | 'strokeWidth'>) {
  const box = regionBetween(start, end);
  context.drawRoundedRect(box.left, box.top, box.right - box.left, box.bottom - box.top, {
    fillColor, strokeColor: strokeWidth ? strokeColor : undefined, strokeWidth, radius,
  });
}

export function containsLassoPoint(polygon: readonly ChartPoint[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!, b = polygon[j]!;
    if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

export function createChartRange(source: {
  read(): { domain: AxisDomain; visible: AxisDomain; logarithmic?: boolean; reversed?: boolean; minimumSpan?: number; overview: readonly number[] } | null;
  write(domain: AxisDomain): void;
  subscribe(listener: () => void): () => void;
}): NonNullable<ChartToolTarget['range']> {
  let original: readonly number[] | undefined, reversed: number[] = [];
  const normalize = (value: number) => Math.min(100, Math.max(0, value));
  return {
    read() {
      const state = source.read();
      if (!state) return null;
      const transform = state.logarithmic ? Math.log : (value: number) => value;
      const minimum = transform(state.domain.min), span = transform(state.domain.max) - minimum;
      if (!(span > 0) || !Number.isFinite(span)) return null;
      const percent = (value: number) => normalize((transform(value) - minimum) / span * 100);
      const limit = state.minimumSpan === undefined ? {} : { minimumSpan: state.minimumSpan };
      if (state.reversed) {
        if (original !== state.overview) {
          original = state.overview;
          reversed = [...original].reverse();
        }
        return { ...limit, start: 100 - percent(state.visible.max), end: 100 - percent(state.visible.min), overview: reversed };
      }
      return { ...limit, start: percent(state.visible.min), end: percent(state.visible.max), overview: state.overview };
    },
    write(start, end) {
      const state = source.read();
      if (!state || !Number.isFinite(start) || !Number.isFinite(end) || normalize(start) >= normalize(end)) return;
      const transform = state.logarithmic ? Math.log : (value: number) => value;
      if (state.reversed) [start, end] = [100 - end, 100 - start];
      const inverse = state.logarithmic ? Math.exp : (value: number) => value;
      const minimum = transform(state.domain.min), span = transform(state.domain.max) - minimum;
      if (span > 0) source.write({ min: inverse(minimum + span * normalize(start) / 100), max: inverse(minimum + span * normalize(end) / 100) });
    },
    subscribe: source.subscribe,
  };
}

export function sampleOverview(length: number, sample: (index: number) => number, previous?: number[]): number[] {
  const count = Math.min(160, length);
  let values = previous?.length === count ? previous : new Array<number>(count);
  for (let i = 0; i < count; i++) {
    const value = sample(count <= 1 ? 0 : Math.round(i * (length - 1) / (count - 1)));
    if (values === previous) {
      if (Object.is(value, previous[i])) continue;
      values = previous.slice();
    }
    values[i] = value;
  }
  return values;
}

export function attachChartInteractionTools(surface: HTMLElement, target: ChartToolTarget): ChartInteractionTools & {
  isDragging(): boolean; refresh(): void; dispose(): void;
} {
  const doc = surface.ownerDocument;
  const win = doc.defaultView!;
  const modes: ChartDragMode[] = ['pan'];
  if (target.zoom) modes.push('box-zoom');
  if (target.visit) modes.push('brush', 'lasso');
  const events = new win.AbortController();
  const listener = { signal: events.signal };
  const subscribers = new Set<(selection: ChartSelection) => void>();
  const originalTouch = surface.style.touchAction;
  let mode: ChartDragMode = 'pan';
  let selection: ChartSelection = [];
  let marks: ChartPoint[] = [];
  let selectedIndices: ChartSelectionIndex | undefined;
  let reposition = false;
  let active: { pointerId: number; bounds: ChartRegion; rect: DOMRect; points: ChartPoint[]; last: ChartPoint } | undefined;
  let layer: HTMLCanvasElement | undefined;
  let paint: Canvas2DRenderContext | undefined;
  let appearance: ReturnType<typeof readGestureAppearance> | undefined;
  let frame: number | undefined;
  let listenViewport: (() => void) | undefined;

  function commitSelection(next: ChartSelection, visible?: ChartPoint[]) {
    selection = next;
    const index = indexChartSelection(next);
    selectedIndices = target.highlight?.(next, index) ? undefined : index;
    marks = selectedIndices && visible ? visible : [];
    reposition = !visible && !!selectedIndices?.size;
    drawLater();
    for (const listener of subscribers) listener(next);
  }
  function setSelection(items: ChartSelection) {
    if (events.signal.aborted || items === selection) return;
    if (items.length === selection.length && items.every((item, i) => {
      const previous = selection[i]!;
      return item.seriesId === previous.seriesId && item.dataIndex === previous.dataIndex && item.datum === previous.datum;
    })) return;
    commitSelection([...items]);
  }
  function clearSelection() {
    if (selection.length || marks.length) commitSelection([]);
  }
  function draw() {
    frame = undefined;
    if (reposition) {
      reposition = false;
      marks = [];
      const bounds = target.bounds();
      if (bounds && selectedIndices?.size) target.visit?.(bounds, (x, y, seriesId, index) => {
        if (marks.length < 1000 && selectedIndices?.get(seriesId)?.has(index)) marks.push({ x, y });
      });
    }
    if (!active && !marks.length) { if (layer) layer.hidden = true; return; }
    if (!layer) {
      layer = doc.createElement('canvas');
      layer.className = 'chart-gesture-layer';
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;border-radius:inherit';
      (surface.tagName === 'CANVAS' ? surface.parentElement : surface)?.append(layer);
      paint = new Canvas2DRenderContext();
      paint.attachCanvas(layer);
    }
    layer.hidden = false;
    const { radius, strokeWidth, ringRadius, ringWidth } = appearance ??= readGestureAppearance(surface);
    paint!.render(surface.clientWidth, surface.clientHeight, context => {
      const bounds = active?.bounds ?? target.bounds();
      if (!bounds) return;
      context.save();
      context.clipRect(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);
      if (ringWidth && ringRadius) for (const mark of marks) {
        context.drawCircle(mark.x, mark.y, ringRadius, { strokeColor: ringColor, strokeWidth: ringWidth });
      }
      if (active) {
        if (mode === 'lasso') context.drawPath([...active.points, active.last], {
          fillColor, strokeColor: strokeWidth ? strokeColor : undefined, strokeWidth, closed: true,
        });
        else drawGestureBox(context, active.points[0]!, active.last, { radius, strokeWidth });
      }
      context.restore();
    });
  }
  function drawLater() { frame ??= win.requestAnimationFrame(draw); }
  function finish() {
    const previous = active;
    active = undefined;
    if (previous && surface.hasPointerCapture?.(previous.pointerId)) surface.releasePointerCapture(previous.pointerId);
    drawLater();
  }
  function position(event: PointerEvent, rect: DOMRect, bounds: ChartRegion) {
    return { x: Math.min(bounds.right, Math.max(bounds.left, event.clientX - rect.left)),
      y: Math.min(bounds.bottom, Math.max(bounds.top, event.clientY - rect.top)) };
  }
  function down(event: PointerEvent) {
    if (mode === 'pan' || target.enabled?.() === false || active || event.button !== 0 || !event.isPrimary) return;
    const bounds = target.bounds();
    if (!bounds) return;
    const rect = surface.getBoundingClientRect();
    if (!contains(bounds, event.clientX - rect.left, event.clientY - rect.top)) return;
    event.preventDefault();
    event.stopPropagation();
    target.start?.();
    appearance = undefined;
    paint?.invalidateColorCache();
    const start = position(event, rect, bounds);
    active = { pointerId: event.pointerId, bounds, rect, points: [start], last: start };
    surface.setPointerCapture?.(event.pointerId);
    drawLater();
  }
  function move(event: PointerEvent) {
    if (!active || event.pointerId !== active.pointerId) return;
    event.stopPropagation();
    const next = position(event, active.rect, active.bounds);
    const previous = active.points.at(-1)!;
    if (mode === 'lasso' && Math.hypot(next.x - previous.x, next.y - previous.y) >= 3) active.points.push(next);
    active.last = next;
    drawLater();
  }
  function up(event: PointerEvent) {
    if (!active || event.pointerId !== active.pointerId) return;
    const { points, rect, bounds } = active;
    const end = position(event, rect, bounds);
    finish();
    event.stopPropagation();
    let region = regionBetween(points[0]!, end);
    if (mode === 'lasso') {
      points.push(end);
      for (const point of points) {
        region.left = Math.min(region.left, point.x); region.right = Math.max(region.right, point.x);
        region.top = Math.min(region.top, point.y); region.bottom = Math.max(region.bottom, point.y);
      }
    }
    if (region.right - region.left < minGestureSize || region.bottom - region.top < minGestureSize) return;
    if (mode === 'box-zoom') { target.zoom?.(region); return; }
    const next: ChartSelectionItem[] = [], visible: ChartPoint[] = [];
    target.visit?.(region, (x, y, seriesId, dataIndex, datum) => {
      if (!contains(region, x, y) || (mode === 'lasso' && !containsLassoPoint(points, x, y))) return;
      next.push({ seriesId, dataIndex, datum });
      if (visible.length < 1000) visible.push({ x, y });
    });
    commitSelection(next, visible);
  }
  function setMode(next: ChartDragMode) {
    if (!modes.includes(next) || (next !== 'pan' && target.enabled?.() === false)) throw new RangeError(`Unsupported chart drag mode: ${next}`);
    if (mode === next) return;
    finish();
    mode = next;
    surface.style.touchAction = next === 'pan' ? originalTouch : 'none';
    surface.toggleAttribute('data-chart-drawing', next !== 'pan');
  }
  function refresh() {
    if (!selectedIndices?.size) return;
    reposition = true;
    paint?.invalidateColorCache();
    drawLater();
  }

  surface.addEventListener('pointerdown', down, listener);
  surface.addEventListener('pointermove', move, listener);
  surface.addEventListener('pointerup', up, listener);
  const cancel = (event: PointerEvent) => { if (active?.pointerId === event.pointerId) finish(); };
  surface.addEventListener('pointercancel', cancel, listener);
  surface.addEventListener('lostpointercapture', cancel, listener);
  win.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active && !event.isComposing && !event.defaultPrevented) finish();
  }, listener);
  listenViewport = target.range?.subscribe(refresh);
  const resize = win.ResizeObserver && new win.ResizeObserver(refresh);
  resize?.observe(surface);
  return {
    get modes(): readonly ChartDragMode[] { return target.enabled?.() === false ? ['pan'] : modes; },
    setMode, getSelection: () => selection, setSelection, clearSelection, isDragging: () => !!active, refresh,
    subscribeSelection(listener) {
      if (events.signal.aborted) return idle;
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    getRange: () => target.range?.read() ?? null,
    setRange: (start, end) => { target.start?.(); target.range?.write(start, end); },
    subscribeRange: listener => target.range?.subscribe(listener) ?? idle,
    dispose() {
      if (events.signal.aborted) return;
      events.abort();
      selection = [];
      selectedIndices = undefined;
      marks = [];
      resize?.disconnect();
      listenViewport?.();
      finish();
      if (frame !== undefined) win.cancelAnimationFrame(frame);
      surface.style.touchAction = originalTouch;
      surface.removeAttribute('data-chart-drawing');
      paint?.dispose();
      layer?.remove();
      subscribers.clear();
    },
  };
}
