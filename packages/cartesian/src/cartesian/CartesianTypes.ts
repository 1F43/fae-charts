/** Defines cartesian types fields for layout, metrics, and radius. */

import {
  type RenderContext, type LineInterpolation, type ChartNavigationOptions, type ChartTooltipOptions, type LineStyle, type LocaleOptions, type NumericScaleType, type NumericSeriesData,
  type RenderBackendId, type RenderLinearGradient, type RenderSchedulingOptions, canvasColors, type ChartMetrics, type ChartNumberFormatOptions,
} from '@fae-suite/charts-core';

export interface CartesianPaintFrame {
  context: RenderContext;
  layout: Readonly<import('./CartesianAxes.js').CartesianLayout>;
  style: Readonly<CartesianChartStyle>;
  metrics: ChartMetrics;
  radius: number;
}

export interface CustomSeriesFrame extends CartesianPaintFrame {
  color: string;
  yScale: import('@fae-suite/charts-core').NumericScale;
  xValues: Readonly<Float64Array>;
  yValues: Readonly<Float64Array>;
  start: number;
  end: number;
}

export interface CartesianPoint {
  x: number;
  y: number;
}

export interface CartesianAxisOptions {
  type?: NumericScaleType;
  title?: string;
  /** Keep a manually panned or zoomed X viewport anchored to advancing live data. */
  followLatest?: boolean;
  min?: number;
  max?: number;
  includeZero?: boolean;
  padding?: number;
  targetTickCount?: number;
  format?: (value: number) => string;
  labels?: boolean;
  reverse?: boolean;
}

export interface CartesianAreaStyle {
  /** A numeric baseline or the visible y-domain minimum. */
  baseline?: number | 'domain-min';
  fill?: string | RenderLinearGradient;
}

export interface CartesianLineSeries {
  id: string;
  name: string;
  data?: readonly CartesianPoint[];
  /** Independent sorted numeric columns. Supply either data or numericData. */
  numericData?: NumericSeriesData;
  /** Join across missing/nonfinite Y values. By default they split line/area geometry. */
  connectGaps?: boolean;
  /** Auto preserves extrema at screen density; exact submits every visible observation. */
  detail?: 'auto' | 'exact';
  /** Opt into normalized-data reuse. Keep the array identity and revision
   * unchanged only while its values are unchanged; increment after mutation.
   * Omit to preserve setOptions' unconditional snapshot refresh behavior. */
  dataRevision?: number;
  color: string;
  visible?: boolean;
  /** Exclude an auxiliary series from an opt-in legend. */
  showInLegend?: boolean;
  /** Hide this auxiliary series with the referenced legend series. */
  visibilityGroup?: string;
  /** Exclude an auxiliary series from axis/nearest tooltip rows. */
  includeInTooltip?: boolean;
  /** Rendering primitive. Lines remain the default. */
  type?: 'line' | 'bar';
  /** Select the optional secondary numeric scale. */
  yAxis?: 'left' | 'right';
  /** Draw the connecting stroke. Set to false for scatter-only series. */
  lineVisible?: boolean;
  paint?: (frame: CustomSeriesFrame) => void;
  interpolation?: LineInterpolation;
  lineWidth?: number;
  lineDash?: number[];
  /** Shared line style; takes precedence over lineDash, including solid. */
  lineStyle?: LineStyle;
  barWidthRatio?: number;
  /** Bar series sharing a group name are drawn side by side within each x slot. */
  barGroup?: string;
  /** Histogram/bar appearance. Defaults follow the financial chart's volume
   * bars: a slightly rounded body with a stronger same-series outline. */
  barStyle?: {
    radius?: number;
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    /** Full-column treatment for the active histogram observation. Defaults
     * derive from the series color and do not use the point-hover marker. */
    hover?: {
      fillColor?: string;
      strokeColor?: string;
      strokeWidth?: number;
    };
  };
  area?: CartesianAreaStyle;
  points?: {
    visible?: boolean;
    radius?: number;
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
    /** Marker-only collision policy. Data, line geometry, and hit testing are
     * never reduced when overlapping markers are hidden. */
    overlap?: 'allow' | 'hide';
    /** Empty screen-space gap between retained marker edges, in CSS pixels. */
    minimumGap?: number;
    /** Restrict static markers without changing line or tooltip observations. */
    show?: 'all' | 'last';
    hover?: {
      visible?: boolean;
      radius?: number;
      fillColor?: string;
      strokeColor?: string;
      strokeWidth?: number;
    };
  };
}

export interface OhlcPoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface CartesianOhlcSeries extends Pick<CartesianLineSeries,
  'id' | 'name' | 'visible' | 'showInLegend' | 'visibilityGroup' | 'includeInTooltip' | 'yAxis' | 'dataRevision' | 'barWidthRatio'> {
  type: 'candlestick' | 'ohlc';
  data: readonly OhlcPoint[];
  numericData?: never;
  color?: string;
  upColor?: string;
  downColor?: string;
  candleStyle?: { radius?: number; wickWidth?: number; bodyStrokeWidth?: number };
  /** Volume bars occupy a fraction of the bottom of the price plot. */
  volume?: { heightRatio?: number; upColor?: string; downColor?: string };
}

export type CartesianSeries = CartesianLineSeries | CartesianOhlcSeries;

export function isOhlcSeries(series: CartesianSeries): series is CartesianOhlcSeries {
  return series.type === 'candlestick' || series.type === 'ohlc';
}

export function cartesianSeriesColor(series: CartesianSeries): string {
  return isOhlcSeries(series) ? series.color ?? series.upColor ?? canvasColors.positive : series.color;
}

export interface CartesianMarkerLine {
  id: string;
  axis: 'x' | 'y';
  value: number;
  label?: string;
  axisLabel?: boolean;
  color: string;
  labelColor?: string;
  strokeWidth?: number;
  dash?: number[];
  /** Shared line style; takes precedence over dash, including solid. */
  lineStyle?: LineStyle;
  arrow?: {
    /** Arrow head is drawn at the positive/top end of the marker. */
    visible?: boolean;
    size?: number;
  };
}

export interface CartesianPointLabel {
  x: number;
  y: number;
  /** Display text supplied by the host, already localized. */
  text: string;
  yAxis?: 'left' | 'right';
  color?: string;
  /** Side of the anchor point. Defaults to above. */
  position?: 'above' | 'below' | 'left' | 'right';
  /** Gap between the anchor point and the text, in CSS pixels. Defaults to 6. */
  offset?: number;
  /** Hide a label that would overlap an already drawn label. Defaults to hide. */
  overlap?: 'allow' | 'hide';
}

export interface CartesianChartStyle {
  backgroundColor: string;
  gridColor: string;
  axisColor: string;
  textColor: string;
  textMutedColor: string;
  crosshairColor: string;
  crosshairLabelBackground?: string;
  crosshairLabelText?: string;
  fontSize: number;
  fontFamily?: string;
  metrics?: ChartMetrics;
}

export interface CartesianChartOptions extends LocaleOptions, ChartNumberFormatOptions {
  paintBackground?: (frame: CartesianPaintFrame) => void;
  paintOverlay?: (frame: CartesianPaintFrame) => void;
  xAxis?: CartesianAxisOptions & { time?: Intl.DateTimeFormatOptions; position?: 'top' | 'bottom' };
  yAxis?: CartesianAxisOptions & { position?: 'left' | 'right' };
  yAxisRight?: CartesianAxisOptions;
  series: readonly CartesianSeries[];
  markerLines?: readonly (CartesianMarkerLine | (Omit<CartesianMarkerLine, 'axis' | 'value' | 'color'> & {
    axis: 'y';
    /** Series ID whose last value in the visible x range supplies the price and color. */
    lastVisibleOf: string;
  }))[];
  pointLabels?: readonly CartesianPointLabel[];
  style?: Partial<CartesianChartStyle>;
  showGrid?: boolean;
  showAxes?: boolean;
  /** Explicit plot insets for compact/embedded charts such as sparklines. */
  plotInsets?: Partial<{
    left: number;
    right: number;
    top: number;
    bottom: number;
  }>;
  showCrosshair?: boolean;
  showCrosshairLabels?: boolean;
  crosshair?: { snap?: boolean; horizontal?: boolean; xLabel?: boolean; yLabel?: boolean };
  /** Draw markers for visible line observations unless a series overrides it. */
  showLinePoints?: boolean;
  /** Draw the observation marker selected by pointer/tooltip interaction. */
  showHoverPoints?: boolean;
  /** Opt-in package legend. Its default appearance is shared across chart hosts. */
  legend?: boolean;
  backend?: RenderBackendId;
  rendering?: Partial<RenderSchedulingOptions>;
  tooltip?: false | ChartTooltipOptions;
  interaction?: ChartNavigationOptions & {
    /** Axis keeps one nearest observation per series; nearest returns only the
     * closest rendered observation and is suitable for scatter plots. */
    mode?: 'axis' | 'nearest';
    /** Optional screen-space hit radius for nearest mode. */
    hitRadius?: number;
  };
}

export interface CartesianTooltipSeriesValue {
  ohlc?: Readonly<OhlcPoint>;
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
}

export interface CartesianTooltipDatum {
  x: number;
  hoveredId?: string;
  anchorId?: string;
  values: readonly CartesianTooltipSeriesValue[];
}

export function createCustomSeries(options: Omit<CartesianLineSeries, 'type' | 'paint'> & {
  paint: (frame: CustomSeriesFrame) => void;
}): CartesianLineSeries {
  return { ...options, type: 'line' };
}
