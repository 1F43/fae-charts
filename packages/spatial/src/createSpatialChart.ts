/** Provides spatial style keys, spatial canvas options, and spatial theme options for create spatial chart. */

import {
  NavigationMotion, navigationDuration, wheelZoomDelta, chartReaderText, describeChartSeries, type ChartRuntimeHost, canvasColors, chartAppearanceKeys, defaultSeriesPalette, readChartAppearance,
  bindSeriesLegend, markRadius, RenderColors, mountModelCanvas, type ChartNavigationOptions, attachChartInteractionTools,
} from '@fae-suite/charts-core';
import { mountSeriesLegend } from './legend.js';
import { SpatialChartModel } from './SpatialChartModel.js';
import type { SpatialChartOptions } from './SpatialChartTypes.js';

export const spatialStyleKeys = {
  axisColor: chartAppearanceKeys.spatialAxis, gridColor: chartAppearanceKeys.spatialGrid,
  textColor: chartAppearanceKeys.spatialTickText, textMutedColor: chartAppearanceKeys.spatialAxisTitle,
} as const;

export type SpatialCanvasOptions = Omit<SpatialChartOptions, 'pointBackend' | 'rendering' | 'style'> & {
  style?: Partial<SpatialChartOptions['style']>;
  accessibleLabel?: string;
  onCameraChange?: (camera: ReturnType<SpatialChartModel['getCamera']>) => void;
  interaction?: ChartNavigationOptions;
};

export function spatialThemeOptions(host: HTMLElement, options: SpatialCanvasOptions, colors = new RenderColors(host.ownerDocument, host)) {
  const palette = options.style?.pointColors?.length ? options.style.pointColors : defaultSeriesPalette;
  const series = options.legend ? options.series.map((item, index) => {
    const fallback = palette[index % palette.length] ?? canvasColors.accent;
    const key = item.type === 'column' ? chartAppearanceKeys.spatialColumn
      : item.type === 'vector' ? chartAppearanceKeys.spatialVector
      : item.type === 'volume' ? chartAppearanceKeys.spatialVolumeHigh
      : item.type === 'isosurface' || item.type === 'surface' ? chartAppearanceKeys.spatialSurfaceHigh : undefined;
    return { ...item, color: item.color ?? (key ? `var(${key}, ${fallback})` : fallback) };
  }) : options.series;
  return { ...options, series, style: {
    ...readChartAppearance(host),
    markRadius: markRadius(host),
    backgroundColor: canvasColors.background,
    gridColor: `var(${spatialStyleKeys.gridColor}, ${canvasColors.grid})`,
    axisColor: `var(${spatialStyleKeys.axisColor}, ${canvasColors.border})`,
    textColor: `var(${spatialStyleKeys.textColor}, ${canvasColors.textMuted})`,
    textMutedColor: `var(${spatialStyleKeys.textMutedColor}, ${canvasColors.text})`,
    hoverColor: `var(${chartAppearanceKeys.spatialPointHover}, ${canvasColors.accent})`,
    ...options.style,
    pointColors: palette.map(color => colors.resolve(color)),
  } };
}

export function attachSpatialTools(canvas: HTMLElement, model: SpatialChartModel, invalidate: () => void) {
  const tools = attachChartInteractionTools(canvas, {
    bounds: () => ({ left: 0, top: 0, right: canvas.clientWidth, bottom: canvas.clientHeight }),
    visit: model.visitSelection.bind(model),
    highlight(selection, indices) { const handled = model.setSelection(selection, indices); invalidate(); return handled; },
    start() { model.clearPointer(); invalidate(); },
  });
  const stop = model.subscribeViewport(tools.refresh);
  return { ...tools, dispose() { stop(); tools.dispose(); } };
}

export function createSpatialChart(host: HTMLElement, options: SpatialCanvasOptions, runtime?: ChartRuntimeHost) {
  const legend = bindSeriesLegend(mountSeriesLegend);
  const colors = new RenderColors(host.ownerDocument, host);
  const themed = (options: SpatialCanvasOptions) => spatialThemeOptions(host, options, colors);
  const initial = themed(options);
  const model = new SpatialChartModel(initial);
  let tools: ReturnType<typeof attachChartInteractionTools>;
  const navigation = bindSpatialNavigation(model, options);
  let current = options;
  const chart = mountModelCanvas(host, initial, model, model.renderBase2D.bind(model),
    options => ({ label: chartReaderText(options)('3D chart'), summary: describeChartSeries(options, options.series.filter(legend.visible)) }), runtime, {
      refreshTheme() { colors.clear(); model.setTheme(themed(current).style); },
      update(canvas, next, invalidate, refreshDescription) {
        legend.update(canvas.parentElement!, next.legend, next.series, chartReaderText(next)('Chart legend'),
          item => item.color ?? canvasColors.accent, hidden => {
            model.setHiddenSeries(hidden);
            refreshDescription();
            invalidate();
          });
        tools ??= attachSpatialTools(canvas, model, invalidate);
        navigation.update(canvas, next, invalidate);
      },
      allowHover: () => !navigation.isDragging() && !tools?.isDragging(),
      dispose() { legend.dispose(); tools?.dispose(); navigation.dispose(); },
    });
  return {
    ...chart,
    tools: tools!,
    setOptions(next: SpatialCanvasOptions) {
      chart.setOptions(themed(next));
      current = next;
    },
    resetView() {
      navigation.resetCamera();
      chart.invalidate();
    },
    setCamera(camera: NonNullable<SpatialCanvasOptions['camera']>) {
      navigation.cancelMotion();
      model.setCamera(camera);
      current.onCameraChange?.(model.getCamera());
      chart.invalidate();
    },
  };
}

type SpatialNavigationOptions = Pick<SpatialCanvasOptions, 'camera' | 'interaction' | 'onCameraChange'>;

export function bindSpatialNavigation(model: SpatialChartModel, options: SpatialNavigationOptions) {
  const defaultCamera = model.getCamera();
  let events: AbortController | undefined;
  let motion: NavigationMotion | undefined;
  let current = options;
  let invalidate: () => void;
  const pointers = new Map<number, PointerEvent>();
  const resetCamera = () => {
    motion?.cancel();
    model.resetCamera({ ...defaultCamera, ...current.camera });
    current.onCameraChange?.(model.getCamera());
  };
  const canPan = () => current.interaction?.pan !== false;
  const canZoom = () => current.interaction?.zoom !== false;
  return {
    resetCamera,
    cancelMotion: () => motion?.cancel(),
    isDragging: () => pointers.size > 0,
    dispose() {
      motion?.cancel();
      events?.abort();
      events = undefined;
      pointers.clear();
    },
    update(canvas: HTMLElement, next: SpatialNavigationOptions, render: () => void) {
      current = next;
      invalidate = render;
      const drawing = () => canvas.hasAttribute('data-chart-drawing');
      const cursor = () => {
        if (!drawing()) canvas.style.cursor = !canPan() ? '' : pointers.size ? 'grabbing' : 'grab';
      };
      cursor();
      canvas.style.touchAction = canPan() || canZoom() || drawing() ? 'none' : '';
      if (!canPan() || !canZoom()) motion?.cancel();
      if (events) return;
      const cameraMotion = motion = new NavigationMotion(canvas);
      let coast: { time: number; dx: number; dy: number; pan: boolean } | undefined;
      events = new canvas.ownerDocument.defaultView!.AbortController();
      const listener = { signal: events.signal };
      const redraw = () => { model.clearPointer(); current.onCameraChange?.(model.getCamera()); invalidate(); };
      const reset = () => { model.clearPointer(); resetCamera(); invalidate(); };
      canvas.tabIndex = 0;
      canvas.setAttribute('aria-keyshortcuts',
        'ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown Plus - Home');
      canvas.addEventListener('keydown', event => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.target !== canvas) return;
        const arrows: Record<string, [number, number]> = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] };
        const direction = arrows[event.key];
        if (event.key === 'Home') { event.preventDefault(); reset(); return; }
        if (direction && canPan()) {
          const pan = event.shiftKey;
          event.preventDefault();
          cameraMotion.push('key-' + event.key + pan, 1, part => {
            const dx = direction[0] * part, dy = direction[1] * part;
            if (pan) model.pan(dx, dy);
            else model.orbit(dx, dy);
            redraw();
          });
          return;
        }
        if (!canZoom() || !['+', '=', '-'].includes(event.key)) return;
        event.preventDefault();
        cameraMotion.push('zoom', event.key === '-' ? 120 : -120, delta => { model.zoom(delta); redraw(); });
      }, listener);
      canvas.addEventListener('dblclick', () => { if (!drawing()) reset(); }, listener);
      canvas.addEventListener('contextmenu', event => { if (canPan() && !drawing()) event.preventDefault(); }, listener);
      canvas.addEventListener('wheel', event => {
        if (!canZoom() || drawing() || event.defaultPrevented || !event.deltaY) return;
        event.preventDefault();
        cameraMotion.push('zoom', wheelZoomDelta(event, canvas.clientHeight) * (event.ctrlKey ? 5 : 1), delta => { model.zoom(delta); redraw(); });
      }, { ...listener, passive: false });
      canvas.addEventListener('pointerdown', event => {
        cameraMotion.cancel();
        coast = undefined;
        if (event.defaultPrevented || drawing() || pointers.size >= 2 || event.button > 2) return;
        if (event.button === 1 ? !canZoom() : !canPan() && !(event.pointerType === 'touch' && canZoom())) return;
        canvas.focus({ preventScroll: true });
        event.preventDefault();
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, event);
        cursor();
        model.clearPointer();
        invalidate();
      }, listener);
      canvas.addEventListener('pointermove', event => {
        const old = pointers.get(event.pointerId);
        if (!old || drawing()) return;
        const dx = event.clientX - old.clientX, dy = event.clientY - old.clientY;
        if (!dx && !dy) return;
        const button = old.buttons;
        pointers.set(event.pointerId, event);
        if (pointers.size === 2) {
          const other = Array.from(pointers.values()).find(p => p !== event)!;
          const distance = (p: PointerEvent) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
          const before = distance(old), after = distance(event);
          if (canZoom() && before && after) model.zoom(1000 * Math.log(before / after));
          if (canPan()) model.pan(dx / 2, dy / 2);
        } else if (button & 4) {
          if (canZoom()) model.zoom(dy * 5);
        } else if (canPan()) {
          const pan = event.shiftKey || !!(button & 2);
          const elapsed = Math.max(8, event.timeStamp - old.timeStamp);
          coast = { time: event.timeStamp, dx: dx / elapsed, dy: dy / elapsed, pan };
          if (pan) model.pan(dx, dy);
          else model.orbit(dx, dy);
        }
        redraw();
      }, listener);
      const release = (event: PointerEvent) => {
        if (!pointers.delete(event.pointerId)) return;
        cursor();
        const velocity = coast;
        coast = undefined;
        if (event.type !== 'pointerup' || pointers.size || !velocity || !canPan() ||
          event.timeStamp - velocity.time > 60 || Math.hypot(velocity.dx, velocity.dy) < 0.15) return;
        const travel = Math.min(navigationDuration(canvas) / 3, 60 / Math.hypot(velocity.dx, velocity.dy));
        cameraMotion.push('inertia', travel, part => {
          if (velocity.pan) model.pan(velocity.dx * part, velocity.dy * part);
          else model.orbit(velocity.dx * part, velocity.dy * part);
          redraw();
        });
      };
      canvas.addEventListener('pointerup', release, listener);
      canvas.addEventListener('pointercancel', release, listener);
      canvas.addEventListener('lostpointercapture', release, listener);
    },
  };
}
