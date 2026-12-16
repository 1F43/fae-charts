/** Manages pointer movement for mark guide. */

import {
  HoverMotion, axisLabelRadius, Canvas2DRenderContext, ChartTooltipController, drawCrosshairBadges, drawCrosshairLines,
  maskAxisTicks, defaultChartMetrics, presentationOf, type ChartTooltipContent, type ChartTooltipSource,
} from '@fae-suite/charts-core';
import type { DashboardSurface } from './surface.js';
import type { DashboardStyle } from './style.js';
import type { Mark } from './paint.js';
import { dashboardValue } from './format.js';
import type { Series } from './model.js';
import type { Plot } from './plot.js';

export interface DashboardCrosshairOptions { visible?: boolean; labels?: boolean; snap?: boolean }

function describe(marks: Mark[], series: Series[], plot: Plot, config: ReturnType<DashboardSurface['getOption']>): ChartTooltipContent {
  const first = marks[0]!, layer = series[first.seriesIndex]!;
  const axis = config.tooltip[0]?.trigger === 'axis';
  const category = plot.horizontal ? plot.y : plot.x;
  const label = category.label(plot.horizontal ? first.y : first.x);
  const title = config.radar ? first.row.name : axis ? label
    : layer.nodeClick != null || first.link || layer.name === first.row.name ? undefined : layer.name;
  const rows = marks.flatMap(mark => {
    const { row, seriesIndex, dataIndex, color } = mark;
    const item = series[seriesIndex]!;
    const swatch = item.nodeClick != null || item.type === 'map' || mark.link ? undefined : color;
    const formatter = item.tooltip?.valueFormatter ?? config.tooltip[0]?.valueFormatter;
    const format = (value: unknown, index: number) => formatter
      ? formatter(value, index, config.maxDecimalPlaces) : dashboardValue(value, config.maxDecimalPlaces);
    const name = mark.label ?? (axis ? item.name : row.name) ?? (category.category ? label : item.name) ?? '';
    const value = row.value;
    if (!Array.isArray(value)) return [{ id: String(seriesIndex), name, value: format(value, dataIndex), color: swatch }];
    const fields = item.encode?.tooltip ?? (item.type === 'line' ? [1] : value.map((_, i) => i));
    if (fields.length === 1) return [{ id: String(seriesIndex), name, value: format(value[fields[0]!], dataIndex), color }];
    const details: ChartTooltipContent['rows'][number][] = fields.map(i => ({
      id: seriesIndex + '-' + i, detail: true, name: item.dimensions?.[i] ?? config.radar?.indicator[i]?.name ?? '',
      value: format(value[i], dataIndex), color,
    }));
    if (!config.radar) details.unshift({ id: String(seriesIndex), name: name === title ? '' : name, value: '', color });
    return details;
  });
  return { title, rows };
}

export function attachDashboardMarkGuide(chart: DashboardSurface, viewport: HTMLElement, style: () => DashboardStyle) {
  const overlay = viewport.ownerDocument.createElement('canvas');
  overlay.className = 'chart-mark-guide';
  overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
  viewport.append(overlay);
  const renderer = new Canvas2DRenderContext();
  renderer.attachCanvas(overlay);
  let options: DashboardCrosshairOptions | undefined;
  let anchor: { x: number; y: number } | undefined;
  let content: ChartTooltipContent | null = null;
  let pointer: Parameters<ChartTooltipSource['subscribeCrosshair']>[0] = {};
  const tooltip: ChartTooltipController = new ChartTooltipController({
    subscribeCrosshair(listener) { pointer = listener; return () => { pointer = {}; }; },
    getTooltipDatumSnapshot: () => anchor ? { key: 0, anchor, data: content } : null,
    getDefaultTooltipContent: () => content,
  }, viewport, {
    className: 'chart-dashboard-tooltip',
    position: ({ pointer }, w, h) => chart.getOption().tooltip[0]?.position?.([pointer.x, pointer.y], content, tooltip.getElement(), null,
      { contentSize: [w,h], viewSize: [chart.getWidth(), chart.getHeight()] }),
  });
  const motion = new HoverMotion<Mark[]>();
  const win = viewport.ownerDocument.defaultView!;
  let frame: number | undefined;
  let pending: PointerEvent | undefined;
  let position: { x: number; y: number } | undefined;
  let current: Mark | undefined;
  let radius = axisLabelRadius(viewport);
  function cancel() {
    if (frame != null) win.cancelAnimationFrame(frame);
    frame = undefined;
    pending = undefined;
  }
  function hide() {
    cancel();
    motion.reset();
    chart.emphasizeAreas?.(false);
    current = undefined;
    overlay.hidden = true;
    viewport.style.cursor = '';
    anchor = undefined;
    tooltip.hide();
  }
  function display(mark?: Mark, px = mark?.x, py = mark?.y, animate = false) {
    cancel();
    const plot = chart.plot;
    if (px == null || py == null || !plot || viewport.hasAttribute('data-chart-drawing')) { hide(); return; }
    const { bounds, cartesian, x, y } = plot;
    const { width, height, left, right, top, bottom } = bounds;
    const theme = style(), metrics = theme.metrics ?? defaultChartMetrics;
    const config = chart.getOption(), tip = config.tooltip[0]!;
    const axis = chart.axisTooltip;
    chart.emphasizeAreas?.(!!mark && axis);
    const selected = mark && axis ? chart.axisMarks(mark) : mark ? [mark] : [];
    let u = px, v = py;
    if (cartesian && !mark && (px < left || px > right || py < top || py > bottom)) { hide(); return; }
    if (cartesian && options?.snap !== false) {
      if (!axis) { u = Math.round(px); v = Math.round(py); }
      if (x.category) u = x.pixel(Math.round(x.value(px)));
      else if (mark && config.series[mark.seriesIndex]?.itemPayload?.markAxis === 'x') u = mark.x;
      if (y.category) v = y.pixel(Math.round(y.value(py)));
      else if (mark && config.series[mark.seriesIndex]?.itemPayload?.markAxis === 'y') v = mark.y;
      if (mark && axis) {
        const nearest = selected.reduce((a,b) => Math.hypot(a.x-px,a.y-py) <= Math.hypot(b.x-px,b.y-py) ? a : b);
        u = nearest.x; v = nearest.y;
      }
    }
    const stackedArea = axis && selected.some(item => {
      const layer = config.series[item.seriesIndex];
      return layer?.type === 'line' && layer.stack && layer.areaStyle;
    });
    anchor = {
      x: axis && !(stackedArea && plot.horizontal) ? u : px,
      y: axis && !(stackedArea && !plot.horizontal) ? v : py,
    };
    viewport.style.cursor = mark?.drag ? 'grab' : mark ? 'pointer' : '';
    overlay.hidden = false;
    const duration = !animate || config.animation === false ? 0 : presentationOf(metrics).animationUpdateDuration;
    const key = mark ? mark.seriesIndex + '/' + mark.dataIndex : null;
    const render = () => {
      frame = undefined;
      if (pending) { readPointer(); return; }
      renderer.render(width, height, context => {
        const ctx = overlay.getContext('2d')!;
        ctx.save();
        if (cartesian && !axis) { ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip(); }
        const active = motion.draw(context,key,mark ? selected : null,duration,items => {
          for (const item of items) {
            ctx.save();
            if (item.hover) item.hover(ctx);
            else if (axis || item.pointRadius != null) {
              ctx.beginPath();
              ctx.arc(item.x, item.y, (item.pointRadius ?? metrics.pointRadius) + (axis ? 0 : presentationOf(metrics).pointHoverGrowth), 0, 2*Math.PI);
              ctx.fillStyle = axis ? theme.background : item.color; ctx.fill();
              ctx.strokeStyle = item.color; ctx.lineWidth = metrics.markHoverStrokeWidth; ctx.stroke();
            } else {
              ctx.strokeStyle = theme.text; ctx.lineWidth = metrics.markHoverStrokeWidth; if (item.path) ctx.stroke(item.path);
            }
            ctx.restore();
          }
        });
        if (active) frame = win.requestAnimationFrame(render);
        ctx.restore();
        if (!cartesian || !(options?.visible ?? options?.labels)) return;
        drawCrosshairLines(context, bounds, u, v, undefined, true, metrics);
        if (!options?.labels) return;
        const mask = (box: Parameters<typeof maskAxisTicks>[2]) => maskAxisTicks(context, plot.labels, box, theme.background, 2);
        drawCrosshairBadges(context, bounds, { fontSize: theme.fontSize, metrics, radius },
          { side: x.axis.position === 'top' ? 'top' : 'bottom', position: u, label: x.label(u), beforeDraw: mask },
          { side: y.axis.position === 'right' ? 'right' : 'left', position: v, label: y.label(v), beforeDraw: mask });
      });
    };
    render();
    if (!mark || tip.show === false || mark.dataIndex < 0) { tooltip.hide(); return; }
    if (mark !== current) content = describe(selected, config.series, plot, config);
    current = mark;
    pointer.move?.(px,py);
  }
  function move(e: PointerEvent) {
    if (e.buttons) { leave(); return; }
    pending = e;
    frame ??= win.requestAnimationFrame(readPointer);
  }
  function readPointer() {
    const e = pending!;
    pending = undefined;
    frame = undefined;
    const rect = viewport.getBoundingClientRect();
    const x = (e.clientX - rect.left) * chart.getWidth() / rect.width;
    const y = (e.clientY - rect.top) * chart.getHeight() / rect.height;
    chart.cancelTransition();
    position = { x, y };
    refresh(true);
  }
  function refresh(animate = false) {
    if (!position || pending) return;
    const { x, y } = position;
    display(chart.hitTest(x, y, chart.axisTooltip), x, y, animate);
  }
  function leave() {
    position = undefined;
    hide();
  }
  function afterRender() {
    if (pending) return;
    if (position) refresh();
    else hide();
  }
  hide();
  viewport.addEventListener('pointermove', move);
  viewport.addEventListener('pointerleave', leave);
  viewport.addEventListener('pointercancel', leave);
  chart.on('rendered', afterRender);
  chart.on('focus', display);
  return {
    hide,
    refreshTheme() {
      hide();
      renderer.invalidateColorCache();
      radius = axisLabelRadius(viewport);
      refresh();
    },
    tooltipAnchor: () => anchor,
    setOptions(next?: DashboardCrosshairOptions) { options = next; hide(); refresh(); },
    dispose() {
      hide();
      viewport.removeEventListener('pointermove', move);
      viewport.removeEventListener('pointerleave', leave);
      viewport.removeEventListener('pointercancel', leave);
      chart.off('rendered', afterRender);
      chart.off('focus', display);
      renderer.dispose(); tooltip.dispose(); overlay.remove();
    },
  };
}
