/** Provides dashboard reader options, dashboard reader, and describe for keyboard. */

import { formatChartValue, attachChartReader, type LocaleOptions } from '@fae-suite/charts-core';
import type { DashboardSurface } from './surface.js';

export interface DashboardReaderOptions extends LocaleOptions {
  label?: string;
  describe?(series: string, item: unknown, index: number): string;
}

interface ReadableSeries {
  name?: string;
  silent?: boolean;
  data?: readonly unknown[];
  dimensions?: readonly (string | { name?: string })[];
  encode?: { tooltip?: number[] };
  tooltip?: { valueFormatter?: (value: unknown, index: number, maxDecimalPlaces?: number) => string };
}

function describe(series: ReadableSeries, item: unknown, index: number, locale?: string, maxDecimalPlaces?: number): string {
  const display = (v: unknown) => typeof v === 'number' ? formatChartValue(v, locale, maxDecimalPlaces) : v;
  const row = item && typeof item === 'object' && 'value' in item ? item : undefined;
  const value = row ? row.value : item;
  const indices = series.encode?.tooltip;
  const fields = Array.isArray(value) ? (indices?.length ? indices : value.map((_, i) => i)).map(i => {
    const dimension = series.dimensions?.[i];
    const name = typeof dimension === 'string' ? dimension : dimension?.name;
    const text = indices?.length === 1 && series.tooltip?.valueFormatter ? series.tooltip.valueFormatter(value[i], index, maxDecimalPlaces) : display(value[i]);
    return [name, text].filter(part => part != null && part !== '').join(' ');
  }) : [display(value)];
  const label = row && 'name' in row ? row.name : undefined;
  const category = Array.isArray(value) && typeof value[0] === 'string' && indices?.length && !indices.includes(0) ? value[0] : undefined;
  return [series.name, label ?? category, ...fields].filter(part => part != null && part !== '').join(', ');
}

export function attachDashboardReader(host: HTMLElement, instance: DashboardSurface, settings: DashboardReaderOptions) {
  const attributes = ['tabindex', 'aria-describedby', 'aria-keyshortcuts', 'aria-label'];
  const original = attributes.map(key => host.getAttribute(key));
  let selected: { seriesIndex: number; dataIndex: number } | undefined;
  function clear() {
    if (selected && !instance.isDisposed()) {
      instance.dispatchAction({ type: 'downplay', ...selected });
      instance.dispatchAction({ type: 'hideTip' });
    }
    selected = undefined;
  }
  const readerHost = host.ownerDocument.createElement('span');
  if (host.parentNode) host.after(readerHost);
  else host.ownerDocument.body.append(readerHost);
  const reader = attachChartReader(host, readerHost, {
    clear,
    move(direction) {
      const option = instance.getOption();
      const legends = option.legend as { selected?: Record<string, boolean> }[] | undefined;
      const hidden = (name: unknown) => typeof name === 'string' && legends?.some(legend => legend.selected?.[name] === false);
      const all = option.series as ReadableSeries[] | undefined;
      if (!all?.length) return null;
      const step = direction === 'previous' || direction === 'last' ? -1 : 1;
      const moving = selected && (direction === 'previous' || direction === 'next');
      let s = moving ? selected!.seriesIndex : step > 0 ? 0 : all.length - 1;
      let i = moving ? selected!.dataIndex + step : undefined;
      for (; s >= 0 && s < all.length; s += step, i = undefined) {
        const series = all[s]!;
        if (series.silent || hidden(series.name) || !series.data) continue;
        for (let j = i ?? (step > 0 ? 0 : series.data.length - 1); j >= 0 && j < series.data.length; j += step) {
          const item = series.data[j];
          if (item == null || item === '-' || (typeof item === 'object' && 'name' in item && hidden(item.name))) continue;
          clear();
          selected = { seriesIndex: s, dataIndex: j };
          instance.dispatchAction({ type: 'highlight', ...selected });
          instance.dispatchAction({ type: 'showTip', ...selected });
          return settings.describe?.(series.name ?? '', item, j) ?? describe(series, item, j, settings.locale, option.maxDecimalPlaces);
        }
      }
      return null;
    },
  });
  reader.update(settings, settings.label ?? host.getAttribute('aria-label') ?? 'Chart');
  if (original[1]) host.setAttribute('aria-describedby', original[1] + ' ' + host.getAttribute('aria-describedby'));
  return () => {
    clear();
    reader.dispose();
    readerHost.remove();
    attributes.forEach((key, i) => original[i] == null ? host.removeAttribute(key) : host.setAttribute(key, original[i]!));
  };
}
