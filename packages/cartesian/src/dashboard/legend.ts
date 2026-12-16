/** Mounts the applicable series legend next to a dashboard chart. */

import { chartReaderText } from '@fae-suite/charts-core';
import type { DashboardOption } from './model.js';
import type { DashboardSurface } from './surface.js';
import { mountSeriesLegend } from '../legend.js';
import type { DashboardStyle } from './style.js';

type Legend = NonNullable<DashboardOption['legend']>;
type SingleLegend = Exclude<Legend, unknown[]>;
type Target = { seriesIndex: number; dataIndex?: number; color?: string };

export function canUseSeriesLegend(legend: DashboardOption['legend']): legend is SingleLegend {
  return !!legend && !Array.isArray(legend) && legend.orient !== 'vertical' && !legend.formatter && !legend.selector
    && (legend.left == null || legend.left === 'center') && legend.right == null;
}

export function attachDashboardLegend(host: HTMLElement, chart: DashboardSurface, getStyle: () => DashboardStyle) {
  let config: SingleLegend | undefined;
  let targets = new Map<string, Target>();
  let view: ReturnType<typeof mountSeriesLegend> | undefined;
  const frameLabel = chartReaderText({})('Chart legend');
  const onSelect = (event: unknown) => sync((event as { selected?: Record<string, boolean> }).selected);
  const highlight = (name: string, active: boolean) => {
    const target = targets.get(name);
    if (target) chart.dispatchAction({ type: active ? 'highlight' : 'downplay', ...target });
  };
  function sync(selected?: Record<string, boolean>) {
    if (!config || !view) return;
    const active = selected ?? (chart.getOption().legend as SingleLegend[] | undefined)?.[0]?.selected;
    const style = getStyle();
    const entries = Array.from(targets, ([id, target], index) => {
      const fallback = style.palette[index % style.palette.length] ?? style.accent;
      const visual = chart.getVisual(target, 'color');
      return { id, label: id, visible: active?.[id] !== false, disabled: config!.selectedMode === false,
        color: typeof visual === 'string' ? visual : target.color ?? fallback };
    });
    view.update(entries, frameLabel, config.bottom == null ? 'top' : 'bottom');
  }
  function update(next?: SingleLegend) {
    config = next;
    targets = new Map();
    if (!config || config.show === false) {
      view?.dispose();
      view = undefined;
      return;
    }
    const options = chart.getOption();
    const series = (options.series ?? []) as { type?: string; name?: string; data?: readonly unknown[] }[];
    const available = new Map<string, Target>();
    for (const [seriesIndex, layer] of series.entries()) {
      if (layer.name && layer.type !== 'pie' && layer.type !== 'funnel') available.set(layer.name, { seriesIndex });
      if (!['pie', 'radar', 'funnel'].includes(layer.type ?? '')) continue;
      for (const [dataIndex, datum] of (layer.data ?? []).entries()) {
        if (!datum || typeof datum !== 'object' || !('name' in datum) || typeof datum.name !== 'string') continue;
        const item = datum as { name: string; itemStyle?: { color?: string } };
        available.set(item.name, { seriesIndex, dataIndex, color: item.itemStyle?.color });
      }
    }
    const names = config.data?.map(item => typeof item === 'string' ? item : item.name) ?? [...available.keys()];
    for (const name of names) if (name && available.has(name)) targets.set(name, available.get(name)!);
    if (!view && targets.size) view = mountSeriesLegend(host,
      name => chart.dispatchAction({ type: 'legendToggleSelect', name }), highlight);
    sync();
  }
  chart.on('legendselectchanged', onSelect);
  return {
    update,
    dispose() { chart.off('legendselectchanged', onSelect); view?.dispose(); },
  };
}
