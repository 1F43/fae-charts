/** Provides cartesian pane options, count, and theme for create cartesian panes. */

import { axisBadgeSpacing, sharedAxisGutters, linkChartViews, mountChartPanes, readChartAppearance, type ChartPaneStackOptions } from '@fae-suite/charts-core';
import { createCartesianChart, type CartesianCanvasOptions, type CartesianChart } from './createCartesianChart.js';

export interface CartesianPaneOptions {
  panes: readonly CartesianCanvasOptions[];
  ratios?: readonly number[];
  minimumHeight?: number;
  gap?: number;
  splitter?: ChartPaneStackOptions['splitter'];
  cursor?: boolean;
}

export function createCartesianPanes(host: HTMLElement, options: CartesianPaneOptions) {
  const count = options.panes.length;
  if (!count) throw new RangeError('Expected at least one Cartesian pane.');
  if (options.ratios && options.ratios.length !== count) throw new RangeError('Expected one ratio per pane.');
  let theme = readChartAppearance(host);
  let lastPane = options.panes[count - 1]!;
  const band = () => {
    if (lastPane.showAxes === false || lastPane.xAxis?.labels === false && !lastPane.xAxis.title) return 0;
    const badge = axisBadgeSpacing(theme.fontSize, theme.metrics);
    return Math.min(badge.height + 2 * badge.gap, Math.floor(host.clientHeight / count / 2));
  };
  const gap = options.gap ?? Math.round(theme.metrics.axisLabelGap);
  const elements = options.panes.map(() => {
    const pane = host.ownerDocument.createElement('div');
    pane.className = 'chart-pane';
    host.append(pane);
    return pane;
  });
  const stackOptions: ChartPaneStackOptions = {
    gap, ratios: options.ratios ?? elements.map(() => 1),
    mainMinimum: options.minimumHeight, paneMinimum: options.minimumHeight,
    splitter: options.splitter, bottomInset: band,
    onLayout({ sectionHeights }) {
      let top = 0;
      elements.forEach((pane, index) => {
        pane.style.top = top + 'px';
        pane.style.height = (sectionHeights[index]! + (index === count - 1 ? band() : 0)) + 'px';
        top += sectionHeights[index]! + gap;
      });
    },
  };
  const prepare = (pane: CartesianCanvasOptions, index: number): CartesianCanvasOptions => ({
    ...pane,
    xAxis: { labels: index === count - 1, ...pane.xAxis },
    crosshair: { xLabel: index === count - 1, ...pane.crosshair },
  });
  const charts: CartesianChart[] = [];
  const gutters = sharedAxisGutters(() => {
    alignAxes();
    for (const chart of charts) chart.invalidate();
  });
  function alignAxes() {
    charts.forEach((chart, index) => {
      chart.model.alignAxes((left, right) => gutters.measure(left, right, index));
    });
  }
  let stack: ReturnType<typeof mountChartPanes> | undefined;
  let unlink: () => void;
  try {
    stack = mountChartPanes(host, stackOptions);
    for (const [i, el] of elements.entries()) charts.push(createCartesianChart(el, prepare(options.panes[i]!, i)));
    alignAxes();
    unlink = linkChartViews(charts, { cursor: options.cursor, tooltipHost: host });
  } catch (error) {
    stack?.dispose();
    charts.forEach(chart => chart.dispose());
    elements.forEach(el => el.remove());
    throw error;
  }
  const mountedStack = stack;
  return {
    charts, stack: mountedStack,
    setPane(index: number, pane: CartesianCanvasOptions) {
      const chart = charts[index];
      if (!chart) throw new RangeError(`Unknown Cartesian pane: ${index}`);
      chart.setOptions(prepare(pane, index));
      if (index === count - 1) {
        const previous = band();
        lastPane = pane;
        if (previous !== band()) mountedStack.update();
      }
    },
    resetView() { charts.forEach(chart => chart.resetView()); },
    refreshTheme() {
      theme = readChartAppearance(host);
      gutters.reset();
      charts.forEach(chart => chart.refreshTheme());
      mountedStack.update();
    },
    dispose() {
      unlink();
      mountedStack.dispose();
      charts.forEach(chart => chart.dispose());
      elements.forEach(el => el.remove());
    },
  };
}
