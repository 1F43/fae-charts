/** Defines heatmap types fields for x index, y index, and categories. */

import type {
  ChartTooltipOptions, LocaleOptions, RenderBackendId, RenderSchedulingOptions, ChartMetrics,
  ChartNavigationOptions, ChartNumberFormatOptions,
} from '@fae-suite/charts-core';

export interface HeatmapCell<T = unknown> {
  xIndex: number;
  yIndex: number;
  value: number;
  /** Application-owned metadata returned unchanged by hit testing/tooltips. */
  data?: T;
}

export interface HeatmapCategoryAxisOptions {
  categories: readonly string[];
  /** Category typography; leaves axis titles and other axes unchanged. */
  labelFontWeight?: number;
  title?: string;
  /** Explicitly format a category without changing its stable source value. */
  format?: (category: string, index: number) => string;
  reverse?: boolean;
}

export type HeatmapColorScaleOptions = import('@fae-suite/charts-core').ChartColorScaleOptions & {
  /** Show a color scale whose hover fades cells outside the indicated value band. */
  legend?: boolean | { label?: string };
};

/** Value interval represented by the pointer's visual band on a color scale. */
export interface HeatmapColorScaleHover {
  value: number;
  lower: number;
  upper: number;
}

export interface HeatmapChartStyle {
  backgroundColor: string;
  gridColor: string;
  axisColor: string;
  textColor: string;
  textMutedColor: string;
  cellBorderColor: string;
  selectionColor: string;
  fontSize: number;
  fontFamily?: string;
  axisLabelRadius?: number;
  metrics?: ChartMetrics;
}

export interface HeatmapChartOptions<T = unknown> extends LocaleOptions, ChartNumberFormatOptions {
  xAxis: HeatmapCategoryAxisOptions & { position?: 'top' | 'bottom' };
  yAxis: HeatmapCategoryAxisOptions & { position?: 'left' | 'right' };
  cells: readonly HeatmapCell<T>[];
  colorScale: HeatmapColorScaleOptions;
  style?: Partial<HeatmapChartStyle>;
  showGrid?: boolean;
  showCrosshair?: boolean;
  showCrosshairLabels?: boolean;
  interaction?: ChartNavigationOptions;
  cell?: {
    borderWidth?: number;
    radius?: number;
    /** Empty space between neighboring cells, in CSS pixels. */
    gap?: number;
  };
  emphasis?: {
    borderColor?: string;
    borderWidth?: number;
  };
  tooltip?: false | ChartTooltipOptions;
  backend?: RenderBackendId;
  rendering?: Partial<RenderSchedulingOptions>;
}

export interface HeatmapTooltipDatum<T = unknown> {
  xIndex: number;
  yIndex: number;
  xCategory: string;
  yCategory: string;
  value: number;
  data?: T;
}
