/** Defines heatmap defaults fields for cell border color and selection color. */

import { defaultCanvasStyle, canvasColors, chartAppearanceKeys } from '@fae-suite/charts-core';
import type { HeatmapChartStyle } from './HeatmapTypes.js';

export const defaultHeatmapChartStyle: Readonly<HeatmapChartStyle> = Object.freeze({
  ...defaultCanvasStyle,
  cellBorderColor: `var(${chartAppearanceKeys.heatmapCellBorder}, ${canvasColors.border})`,
  selectionColor: `var(${chartAppearanceKeys.heatmapSelection}, ${canvasColors.accent})`,
});
