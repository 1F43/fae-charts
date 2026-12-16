/** Provides heatmap canvas options, heatmap tools, and colors for create heatmap chart. */

import {
  chartReaderText, RenderColors, type ChartRuntimeHost, axisLabelRadius, markRadius, readChartAppearance,
  mountModelCanvas, bindChartNavigation, createWindowNavigation, attachChartInteractionTools,
  createChartRange, regionDomains,
} from '@fae-suite/charts-core';
import { HeatmapChartModel } from './HeatmapChartModel.js';
import type { HeatmapChartOptions } from './HeatmapTypes.js';
import { createHeatmapScaleLegend } from './colorScaleLegend.js';

export type HeatmapCanvasOptions<T = unknown> = Omit<HeatmapChartOptions<T>, 'backend' | 'rendering'> & { accessibleLabel?: string };

export function createHeatmapChart<T = unknown>(host: HTMLElement, options: HeatmapCanvasOptions<T>, runtime?: ChartRuntimeHost) {
  const colors = new RenderColors(host.ownerDocument, host);
  let radius = markRadius(host), labels = axisLabelRadius(host, radius);
  const model = new HeatmapChartModel(options, () => labels, () => radius, color => colors.resolve(color));
  const setTheme = () => {
    colors.clear();
    radius = markRadius(host);
    labels = axisLabelRadius(host, radius);
    model.setTheme(readChartAppearance(host));
  };
  setTheme();
  const controls = bindHeatmapTools(model, options);
  let repaintInteraction = () => {};
  const legend = createHeatmapScaleLegend(host, band => {
    if (model.setColorScaleHover(band)) repaintInteraction();
  });
  const chart = mountModelCanvas(host, options, model, model.renderBase.bind(model),
    current => ({ label: chartReaderText(current)('Heatmap'), summary: chartReaderText(current)('Columns: {columns}. Rows: {rows}.', { columns: current.xAxis.categories.length, rows: current.yAxis.categories.length }) }), runtime,
    {
      refreshTheme: setTheme,
      update(canvas, current, invalidate) {
        controls.update(canvas, current, invalidate);
        legend.update(canvas.parentElement!, current);
      },
      allowHover: () => !controls.tools?.isDragging(),
      dispose() { legend.dispose(); controls.dispose(); },
    });
  repaintInteraction = chart.invalidateInteraction;
  return { ...chart, tools: controls.tools!, resetView: controls.reset };
}

export function bindHeatmapTools<T>(model: HeatmapChartModel<T>, options: HeatmapCanvasOptions<T>) {
  let xCount = options.xAxis.categories.length, yCount = options.yAxis.categories.length;
  const limits = () => ({ x: { min: 0, max: xCount }, y: { min: 0, max: yCount } });
  let tools: ReturnType<typeof attachChartInteractionTools> | undefined;
  let invalidateView: (() => void) | undefined;
  const navigation = createWindowNavigation(() => model.getInteractionLayout(), limits, (window) => {
    model.setViewWindow(window);
    invalidateView?.();
  });
  const input = bindChartNavigation(navigation);
  return {
    get tools() { return tools; },
    reset: input.reset,
    dispose() { tools?.dispose(); tools = undefined; input.dispose(); },
    update(canvas: HTMLElement, current: HeatmapCanvasOptions<T>, invalidate: () => void) {
      invalidateView = invalidate;
      tools ??= attachChartInteractionTools(canvas, {
        bounds: () => model.getInteractionLayout(), visit: model.visitSelection.bind(model),
        start() { input.cancelMomentum(); model.clearPointer(); invalidate(); },
        zoom(region) {
          const plot = model.getInteractionLayout();
          if (!plot) return;
          navigation.setInteractionDomains(regionDomains(region, plot.xIndex, plot.yIndex));
        },
        range: createChartRange({ read: () => ({ domain: limits().x, visible: navigation.getWindows().x, reversed: model.isXReversed(), overview: model.getRangeOverview() }),
          write: x => navigation.setInteractionDomains({ x }), subscribe: model.subscribeRange.bind(model) }),
      });
      if (xCount !== current.xAxis.categories.length || yCount !== current.yAxis.categories.length) {
        xCount = current.xAxis.categories.length;
        yCount = current.yAxis.categories.length;
        navigation.resetView();
        model.setViewWindow(limits());
      }
      input.update(canvas, current.interaction, invalidate);
    },
  };
}
