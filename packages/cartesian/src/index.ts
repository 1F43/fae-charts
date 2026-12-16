/** Exposes Cartesian chart creation, rendering, and interaction APIs. */

export * from './cartesian/index.js';
export {
  CartesianChartInteraction, createRangeNavigator, Canvas2DRenderContext, ChartTooltipController,
  chartAppearanceKeys, readChartAppearance, linkChartViews as linkCartesianCharts,
  type ChartNavigationOptions, type ChartDragMode, type ChartInteractionTools, type ChartSelection,
  type ChartSelectionItem, type ChartRange, type ChartRangeNavigatorOptions, type ChartRangeControlState, type ChartMetrics,
} from '@fae-suite/charts-core';
export { attachCartesianTools, createCartesianChart, type CartesianCanvasOptions, type CartesianChart } from './createCartesianChart.js';
export { mountSeriesLegend } from './legend.js';

export { interpolateLine, defaultLineInterpolation, type LineInterpolation } from '@fae-suite/charts-core';

export * from './createCartesianPanes.js';
