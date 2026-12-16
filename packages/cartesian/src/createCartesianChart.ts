/** Creates a browser chart and connects its canvas, input tools, and layout. */

import {
  chartReaderText, describeChartSeries, type ChartRuntimeHost, axisLabelRadius, markRadius, readChartAppearance,
  mountModelCanvas, bindChartNavigation, bindSeriesLegend, attachChartInteractionTools, createChartRange,
  type ChartInteractionTools,
} from '@fae-suite/charts-core';
import { CartesianChartModel } from './cartesian/CartesianChartModel.js';
import { cartesianSeriesColor, type CartesianChartOptions } from './cartesian/CartesianTypes.js';
import { mountSeriesLegend } from './legend.js';

export type CartesianCanvasOptions = Omit<CartesianChartOptions, 'backend' | 'rendering'> & {
  accessibleLabel?: string;
};

export interface CartesianChart {
  readonly model: CartesianChartModel;
  readonly tools: ChartInteractionTools;
  setOptions(options: CartesianCanvasOptions): void;
  invalidate(): void;
  refreshTheme(): void;
  resetView(): void;
  invalidateInteraction(): void;
  exportPng(includeInteraction?: boolean): Promise<Blob>;
  dispose(): void;
}

export function attachCartesianTools(canvas: HTMLElement, model: CartesianChartModel,
  interaction: ReturnType<typeof bindChartNavigation>, invalidate: () => void) {
  return attachChartInteractionTools(canvas, {
    bounds: () => model.getInteractionLayout(),
    visit: model.visitSelection.bind(model),
    start() { interaction.cancelMomentum(); model.clearPointer(); invalidate(); },
    zoom(region) { model.zoomToRegion(region); invalidate(); },
    range: createChartRange({ read: () => model.getRangeOverview(), subscribe: model.subscribeRange.bind(model),
      write(x) { model.setInteractionDomains({ x }); invalidate(); } }),
  });
}

export function createCartesianChart(
  host: HTMLElement,
  initial: CartesianCanvasOptions,
  runtime?: ChartRuntimeHost,
): CartesianChart {
  let radius = markRadius(host);
  const readLabelRadius = () => axisLabelRadius(host, radius);
  let labelRadius = readLabelRadius();
  const model = new CartesianChartModel(initial, () => radius, () => labelRadius, true);
  model.setTheme(readChartAppearance(host));
  const interaction = bindChartNavigation(model);
  let tools: ReturnType<typeof attachChartInteractionTools>;
  const legend = bindSeriesLegend(mountSeriesLegend);
  const chart = mountModelCanvas(host, initial, model, model.renderBase.bind(model),
    options => ({
      label: chartReaderText(options)('Chart'),
      summary: describeChartSeries(options, options.series.map(item => ({
        name: item.name, visible: legend.visible(item),
      }))),
    }),
    runtime, {
      refreshTheme() { radius = markRadius(host); labelRadius = readLabelRadius(); model.setTheme(readChartAppearance(host)); },
      update(canvas, options, invalidate, refreshDescription) {
        tools ??= attachCartesianTools(canvas, model, interaction, invalidate);
        legend.update(canvas.parentElement!, options.legend, options.series, chartReaderText(options)('Chart legend'),
          cartesianSeriesColor, () => {
            model.setSeriesVisibility(new Map(options.series.map(item => [item.id, legend.visible(item)])));
            refreshDescription();
            invalidate();
          });
        interaction.update(canvas, options.interaction, invalidate);
      },
      allowHover: () => !tools?.isDragging(),
      dispose() { tools?.dispose(); legend.dispose(); interaction.dispose(); },
    });
  return { ...chart, tools: tools!, resetView: interaction.reset };
}
