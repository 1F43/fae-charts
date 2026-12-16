/** Creates a dashboard chart in a browser host and applies its options and legend. */

import { dashboardValue } from './format.js';
import { observeChartMotion, surfaceCorners, type ChartNavigationOptions, type ChartNumberFormatOptions } from '@fae-suite/charts-core';
import type { DashboardOption } from './model.js';
import { DashboardSurface } from './surface.js';
import { resolveDashboardStyle, type DashboardStyle } from './style.js';
import { styleDashboardMarks } from './marks.js';
import { attachDashboardMarkGuide, type DashboardCrosshairOptions } from './markGuide.js';
import { attachDashboardLegend, canUseSeriesLegend } from './legend.js';
import { createDashboardNavigation } from './navigation.js';

import { attachDashboardReader, type DashboardReaderOptions } from './keyboard.js';
export type { DashboardReaderOptions } from './keyboard.js';
export type { DashboardCrosshairOptions } from './markGuide.js';

export type DashboardOptions = DashboardOption | ((style: DashboardStyle) => DashboardOption);

export interface DashboardMountOptions extends ChartNumberFormatOptions {
  init?: { devicePixelRatio?: number };
  style?: Partial<DashboardStyle>;
  autoResize?: boolean;
  reader?: DashboardReaderOptions;
  crosshair?: DashboardCrosshairOptions;
  interaction?: ChartNavigationOptions;
}

export function mountDashboardChart(host: HTMLElement,
  option: DashboardOptions, settings: DashboardMountOptions = {}) {
  if (host.querySelector(':scope > [data-dashboard]')) throw new Error('The host already contains a chart.');
  let overrides = settings.style;
  let style = resolveDashboardStyle(host, overrides);
  let source = option;
  let current: DashboardOption;
  const patches = new Map<keyof DashboardOption, DashboardOptions>();
  const resolve = (entry: DashboardOptions) => typeof entry === 'function' ? entry(style) : entry;
  const resolveCurrent = () => {
    const next = { ...resolve(source) };
    const resolved = new Map<DashboardOptions, DashboardOption>();
    for (const [key, entry] of patches) {
      let patch = resolved.get(entry);
      if (!patch) { patch = resolve(entry); resolved.set(entry, patch); }
      if (key in patch) Object.assign(next, { [key]: patch[key] });
    }
    return next;
  };
  let crosshair = settings.crosshair;
  let interaction = settings.interaction;
  let legendConfig: Exclude<DashboardOption['legend'], unknown[]>;
  const materialize = (next: DashboardOption) => {
    const result = styleDashboardMarks({ ...next, maxDecimalPlaces: next.maxDecimalPlaces ?? settings.maxDecimalPlaces }, style, crosshair?.labels,
      () => guide?.tooltipAnchor());
    const previous = legendConfig && instance.getOption().legend;
    legendConfig = canUseSeriesLegend(result.legend) ? result.legend : undefined;
    if (legendConfig) {
      const selected = Array.isArray(previous) ? previous[0]?.selected : undefined;
      result.legend = { ...legendConfig, show: legendConfig.show !== false, selected: { ...selected, ...legendConfig.selected } };
    }
    if (result.tooltip && !Array.isArray(result.tooltip) && result.tooltip.valueFormatter == null) {
      result.tooltip = { ...result.tooltip, valueFormatter: value => dashboardValue(value, result.maxDecimalPlaces) };
    }
    navigation.configure(result, interaction);
    const description = settings.reader?.label;
    return description ? { ...result, aria: { ...result.aria, label: { ...result.aria?.label, description } } } : result;
  };
  const originalRole = host.getAttribute('role');
  const originalLabel = host.getAttribute('aria-label');
  const originalPosition = host.style.position;
  const instance = new DashboardSurface(host, () => style, settings.init?.devicePixelRatio);
  const setPosition = host.ownerDocument.defaultView?.getComputedStyle(host).position === 'static';
  if (setPosition) host.style.position = 'relative';
  const viewport = instance.viewport;
  const navigation = createDashboardNavigation(instance);
  function applySurface(radius?: number) {
    if (viewport && viewport !== host) {
      viewport.style.borderRadius = radius === undefined ? surfaceCorners : Math.max(0, radius) + 'px';
      viewport.style.overflow = 'hidden';
    }
  }
  applySurface(settings.style?.surfaceRadius);
  let closed = false;
  const dispose = () => {
    closed = true;
    instance.dispose();
    for (const [name, value] of [['role', originalRole], ['aria-label', originalLabel]] as const) {
      if (value === null) host.removeAttribute(name);
      else host.setAttribute(name, value);
    }
    if (setPosition && host.style.position === 'relative') host.style.position = originalPosition;
  };
  let observer: ResizeObserver | undefined;
  let stopMotion: (() => void) | undefined;
  let detachReader: (() => void) | undefined;
  let guide: ReturnType<typeof attachDashboardMarkGuide> | undefined;
  let legend: ReturnType<typeof attachDashboardLegend> | undefined;
  const reapply = () => {
    const next = resolveCurrent();
    instance.setOption(materialize(next), { notMerge: true, animate: false });
    current = next;
    legend?.update(legendConfig);
  };
  try {
    current = resolveCurrent();
    instance.setOption(materialize(current), { notMerge: true });
    legend = attachDashboardLegend(host, instance, () => style);
    legend.update(legendConfig);
    if (viewport) guide = attachDashboardMarkGuide(instance, viewport, () => style);
    guide?.setOptions(crosshair);
    stopMotion = observeChartMotion(host, () => {
      style = resolveDashboardStyle(host, overrides);
      instance.cancelTransition();
      guide?.refreshTheme();
    });
    if (settings.reader) detachReader = attachDashboardReader(host, instance, settings.reader);
    const Observer = host.ownerDocument.defaultView?.ResizeObserver;
    if (settings.autoResize !== false && Observer) {
      observer = new Observer(([entry]) => {
        if (!entry || instance.isDisposed()) return;
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0 && (host.clientWidth !== instance.getWidth() || host.clientHeight !== instance.getHeight())) {
          guide?.hide();
          instance.resize();
          navigation.tools.refresh();
        }
      });
      observer.observe(host);
    }
  } catch (error) {
    detachReader?.();
    observer?.disconnect();
    guide?.dispose();
    legend?.dispose();
    stopMotion?.();
    navigation.dispose();
    dispose();
    throw error;
  }
  return {
    instance,
    tools: navigation.tools,
    resetView: navigation.reset,
    setInteraction(next: ChartNavigationOptions) {
      if (closed) return;
      interaction = next;
      guide?.hide();
      reapply();
      navigation.refresh();
    },
    setCrosshair(next: DashboardCrosshairOptions) {
      const configure = crosshair === undefined || crosshair.labels !== next.labels;
      crosshair = next;
      if (configure) reapply();
      guide?.setOptions(next);
    },
    setOptions(next: DashboardOptions, update: { notMerge?: boolean } = { notMerge: true }) {
      if (closed) return;
      const patch = resolve(next);
      const merged = update.notMerge ? patch : { ...current, ...patch };
      instance.setOption(materialize(merged), { notMerge: true, dataChanged: !!update.notMerge || 'series' in patch });
      if (update.notMerge) {
        source = next;
        patches.clear();
      } else {
        for (const key of Object.keys(patch) as (keyof DashboardOption)[]) {
          if (typeof next !== 'function' && typeof source !== 'function') patches.delete(key);
          else patches.set(key, typeof next === 'function' ? next : { [key]: patch[key] });
        }
        if (typeof next !== 'function' && typeof source !== 'function') source = { ...source, ...patch };
      }
      current = merged;
      legend?.update(legendConfig);
      navigation.refresh();
    },
    refreshTheme(next = settings.style) {
      if (closed) return;
      overrides = next;
      guide?.hide();
      style = resolveDashboardStyle(host, overrides);
      guide?.refreshTheme();
      applySurface(overrides?.surfaceRadius);

      reapply();
      navigation.refresh();
    },
    dispose() {
      if (closed) return;
      stopMotion?.();
      detachReader?.();
      observer?.disconnect();
      guide?.dispose();
      legend?.dispose();
      navigation.dispose();
      dispose();
    },
  };
}

export * from './style.js';
