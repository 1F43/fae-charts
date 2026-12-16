/** Defines cartesian defaults fields for crosshair color, crosshair label background, and crosshair label text. */

import { defaultCanvasStyle, crosshairColors } from '@fae-suite/charts-core';
import type { CartesianChartStyle } from './CartesianTypes.js';

export const defaultCartesianChartStyle: Readonly<CartesianChartStyle> = Object.freeze({
  ...defaultCanvasStyle,
  crosshairColor: crosshairColors.line,
  crosshairLabelBackground: crosshairColors.background,
  crosshairLabelText: crosshairColors.text,
});
