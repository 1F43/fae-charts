/** Manages keyboard navigation, pointer gestures, and pointer movement for range navigator. */

import { interpolateLine, type LineInterpolation } from '../rendering/smoothLine.js';
import { Canvas2DRenderContext } from '../canvas/Canvas2DRenderContext.js';
import type { ChartInteractionTools, ChartRange } from './interactionTools.js';
import { canvasColors, chartAppearanceKeys, presentationOf, readChartAppearance } from '../theme/appearance.js';

export interface ChartRangeControlState {
  label: string;
  start: number;
  end: number;
  disabled: boolean;
}

export interface ChartRangeNavigatorOptions {
  interpolation?: LineInterpolation;
  label?: string;
  mountControls?(host: HTMLElement, onChange: (start: number, end: number) => void): {
    update(state: ChartRangeControlState): void;
    dispose(): void;
  };
}

type Edge = 'start' | 'end';
const step = 0.5;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function createRangeNavigator(host: HTMLElement, tools: ChartInteractionTools, options: ChartRangeNavigatorOptions = {}) {
  const doc = host.ownerDocument, win = doc.defaultView!;
  const label = options.label ?? 'Visible X range';
  const root = doc.createElement('section');
  root.className = 'chart-range-navigator';
  root.setAttribute('aria-label', 'Range navigator');
  const overview = doc.createElement('div');
  overview.className = 'chart-range-overview';
  overview.setAttribute('role', 'group');
  overview.setAttribute('aria-label', label);
  const graph = doc.createElement('canvas');
  const window = doc.createElement('div');
  window.className = 'chart-range-window';
  graph.setAttribute('aria-hidden', 'true');
  const controller = new win.AbortController();
  const { signal } = controller;
  const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });
  const handle = (edge: Edge) => {
    const element = doc.createElement('div');
    element.className = 'chart-range-handle';
    element.dataset.edge = edge;
    element.setAttribute('role', 'slider');
    element.setAttribute('aria-label', label + (edge === 'start' ? ' minimum' : ' maximum'));
    element.addEventListener('keydown', event => {
      if (!current) return;
      const value = current[edge], delta = event.shiftKey ? step * 10 : step;
      const keys: Record<string, number> = {
        ArrowLeft: value - delta, ArrowDown: value - delta, ArrowRight: value + delta, ArrowUp: value + delta,
        PageDown: value - step * 10, PageUp: value + step * 10, Home: 0, End: 100,
      };
      const next = keys[event.key];
      if (typeof next !== 'number') return;
      event.preventDefault();
      resize(edge, next, current);
    }, { signal });
    return element;
  };
  const lower = handle('start'), upper = handle('end');
  window.append(lower, upper);
  overview.append(graph, window);
  root.append(overview);
  host.append(root);
  const controls = options.mountControls?.(root.appendChild(doc.createElement('div')), tools.setRange);
  const surface = new Canvas2DRenderContext();
  surface.attachCanvas(graph);
  let metrics = readChartAppearance(root).metrics;
  let current: ChartRange | null = null;
  let drawn: readonly number[] | undefined;
  let pointer: { id: number; width: number; origin: number; initial: ChartRange; edge?: Edge } | undefined;

  function paint() {
    const data = current?.overview;
    drawn = data;
    surface.render(overview.clientWidth, overview.clientHeight, context => {
      if (!data?.length) return;
      let min = Infinity, max = -Infinity;
      for (const value of data) if (Number.isFinite(value)) { min = Math.min(min, value); max = Math.max(max, value); }
      if (!Number.isFinite(min)) return;
      const width = overview.clientWidth, height = overview.clientHeight;
      const lineWidth = metrics.markStrokeWidth;
      const inset = Math.min(0.5, presentationOf(metrics).navigatorInset);
      const point = (value: number, i: number) => ({ x: data.length === 1 ? width / 2 : i / (data.length - 1) * width,
        y: max === min ? height / 2 : height * (1 - inset - (value - min) / (max - min) * (1 - 2 * inset)) });
      let segment: { x: number; y: number }[] = [];
      const flush = () => {
        if (segment.length === 1 && lineWidth) {
          const point = segment[0]!;
          context.drawCircle(point.x, point.y, lineWidth, { fillColor: `var(${chartAppearanceKeys.navigatorLine}, ${canvasColors.accent})` });
        }
        if (segment.length > 1 && lineWidth) context.drawPath(interpolateLine(segment, options.interpolation), {
          strokeColor: `var(${chartAppearanceKeys.navigatorLine}, ${canvasColors.accent})`, strokeWidth: lineWidth,
        });
        segment = [];
      };
      data.forEach((value, i) => { if (Number.isFinite(value)) segment.push(point(value, i)); else flush(); });
      flush();
    });
  }
  function updateHandle(element: HTMLElement, min: number, max: number, value: number) {
    element.tabIndex = 0;
    element.setAttribute('aria-valuemin', String(min));
    element.setAttribute('aria-valuemax', String(max));
    element.setAttribute('aria-valuenow', String(value));
    element.setAttribute('aria-valuetext', percent.format(value / 100));
  }
  function refresh() {
    const next = tools.getRange();
    const { start, end } = next ?? { start: 0, end: 100 };
    const span = next?.minimumSpan ?? step;
    if (current?.start !== start || current?.end !== end || current?.minimumSpan !== next?.minimumSpan || !next) {
      window.style.setProperty('--range-start', start + '%');
      window.style.setProperty('--range-width', (end - start) + '%');
      root.hidden = !next;
      window.hidden = !next;
      updateHandle(lower, 0, Math.max(start, end - span), start);
      updateHandle(upper, Math.min(end, start + span), 100, end);
      controls?.update({ label, disabled: !next, start, end });
    }
    current = next;
    if (drawn !== current?.overview) paint();
  }
  function resize(edge: Edge, value: number, { start, end, minimumSpan = step }: ChartRange) {
    if (edge === 'start') tools.setRange(clamp(value, 0, Math.max(start, end - minimumSpan)), end);
    else tools.setRange(start, clamp(value, Math.min(end, start + minimumSpan), 100));
  }
  function move(event: PointerEvent) {
    if (!pointer || pointer.id !== event.pointerId || !current) return;
    const { edge, origin, width, initial } = pointer;
    const delta = (event.clientX - origin) / width * 100;
    if (edge) resize(edge, initial[edge] + delta, initial);
    else {
      const span = initial.end - initial.start;
      const start = clamp(initial.start + delta, 0, 100 - span);
      tools.setRange(start, start + span);
    }
  }
  overview.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !current || pointer) return;
    const { left, width } = overview.getBoundingClientRect();
    if (!width) return;
    const fraction = (event.clientX - left) / width * 100;
    const { start, end } = current;
    const edge = event.target === lower ? 'start' : event.target === upper ? 'end' : undefined;
    if (!edge && end - start >= 100) return;
    const inside = fraction >= start && fraction <= end;
    const origin = inside || edge ? event.clientX : left + width * (start + end) / 200;
    pointer = { id: event.pointerId, width, origin, initial: current, edge };
    if (edge) (edge === 'start' ? lower : upper).focus({ preventScroll: true });
    overview.dataset.drag = edge ?? 'pan';
    overview.setPointerCapture(event.pointerId);
    if (!inside && !edge) move(event);
  }, { signal });
  overview.addEventListener('pointermove', move, { signal });
  function finish(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return;
    pointer = undefined;
    delete overview.dataset.drag;
  }
  overview.addEventListener('pointerup', finish, { signal });
  overview.addEventListener('pointercancel', finish, { signal });
  overview.addEventListener('lostpointercapture', finish, { signal });
  const stop = tools.subscribeRange(refresh);
  const observer = new win.ResizeObserver(paint);
  observer.observe(overview);
  refresh();
  return {
    element: root,
    refreshTheme() { metrics = readChartAppearance(root).metrics; surface.invalidateColorCache(); paint(); },
    dispose() { controller.abort(); observer.disconnect(); stop(); controls?.dispose(); surface.dispose(); root.remove(); },
  };
}
