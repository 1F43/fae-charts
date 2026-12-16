/** Connects model, surface, and plot for navigation. */

import {
  regionDomains, bindChartNavigation, createChartRange, createWindowNavigation, type ChartNavigationOptions,
  attachChartInteractionTools, sampleOverview, type ChartRegion, type SelectionVisitor,
} from '@fae-suite/charts-core';
import type { DashboardOption } from './model.js';
import type { DashboardSurface } from './surface.js';
import { first } from './plot.js';

const full = () => ({ x: { min: 0, max: 100 }, y: { min: 0, max: 100 } });

export function createDashboardNavigation(instance: DashboardSurface) {
  const surface = instance.viewport;
  let available = false, geographic = false;
  const listeners = new Set<() => void>();
  const refresh = () => { for (const listener of listeners) listener(); };
  const viewport = createWindowNavigation(() => {
    if (!available || !instance.plot) return null;
    const { x, y, bounds } = instance.plot;
    return {
      ...bounds, uniformZoom: geographic,
      xAxisPosition: x.axis.position === 'top' ? 'top' : 'bottom', xReversed: !!x.axis.inverse,
      yAxisPosition: y.axis.position === 'right' ? 'right' : 'left', yReversed: geographic || !!y.axis.inverse,
    };
  }, full, next => {
    instance.setWindows(next);
    refresh();
  });
  const input = bindChartNavigation(viewport);
  function visit(region: ChartRegion, emit: SelectionVisitor) {
    const { series } = instance.getOption();
    for (const { x, y, seriesIndex, dataIndex, row } of instance.marks) {
      if (dataIndex < 0 || x < region.left || x > region.right || y < region.top || y > region.bottom) continue;
      const layer = series[seriesIndex]!;
      emit(x, y, layer.id ?? layer.name ?? String(seriesIndex), dataIndex, layer.data?.[dataIndex] ?? row);
    }
  }
  function zoom(region: ChartRegion) {
    const plot = viewport.getInteractionLayout();
    if (!plot) return;
    const map = (dimension: 'x' | 'y', pixel: number) => {
      const horizontal = dimension === 'x';
      const domain = plot[dimension];
      const edge = horizontal ? plot.left : plot.bottom;
      const span = (horizontal ? plot.right : plot.top) - edge;
      const reversed = horizontal ? plot.xReversed : plot.yReversed;
      const ratio = (pixel - edge) / span;
      return domain.min + (reversed ? 1 - ratio : ratio) * (domain.max - domain.min);
    };
    viewport.setInteractionDomains(regionDomains(region, pixel => map('x', pixel), pixel => map('y', pixel)));
  }
  const tools = attachChartInteractionTools(surface, {
    enabled: () => available, bounds: () => viewport.getInteractionLayout(),
    start: () => input.cancelMomentum(), visit, zoom,
    highlight(selection) {
      if (!geographic) return false;
      instance.highlight(0, selection.map(item => item.dataIndex));
      return true;
    },
    range: createChartRange({
      read() {
        if (!available || geographic || !instance.plot) return null;
        const { rows, horizontal, x } = instance.plot;
        const points = rows.find(row => row.length) ?? [];
        return { domain: full().x, visible: viewport.getWindows().x, reversed: x.axis.inverse,
          overview: sampleOverview(points.length, i => points[i]!.point[horizontal ? 0 : 1]) };
      },
      write: x => viewport.setInteractionDomains({ x }),
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    }),
  });
  instance.on('legendselectchanged', refresh);
  return {
    tools, refresh,
    configure(option: DashboardOption, settings?: ChartNavigationOptions) {
      const layer = first(option.series);
      const map = layer?.type === 'map' || layer?.type === 'sankey' || layer?.type === 'treemap';
      if (map !== geographic || (map && !layer.roam)) { tools.clearSelection(); input.reset(); }
      geographic = map;
      available = !!(settings && option.xAxis && option.yAxis) || map;
      input.update(surface, map ? { pan: !!layer.roam, zoom: !!layer.roam } : available ? settings : undefined);
      if (!available) tools.setMode('pan');
    },
    reset() { input.reset(); },
    dispose() {
      instance.off('legendselectchanged', refresh);
      tools.dispose();
      input.dispose();
      listeners.clear();
    },
  };
}
