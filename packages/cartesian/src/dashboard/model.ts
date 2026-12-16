/** Defines the options, data, axes, and legends used by dashboard chart builders. */

import type { ChartNumberFormatOptions } from '@fae-suite/charts-core';

type Length = number | string;
type Extent = { min: number; max: number };
type Limit = number | ((extent: Extent) => number);
type Options = Record<string, unknown>;
type ItemStyle = Options & { color?: string; borderRadius?: number; opacity?: number; borderColor?: string; borderWidth?: number };
export interface Axis extends Options {
  type?: 'category' | 'value' | 'time' | 'log';
  position?: string;
  data?: string[];
  scale?: boolean;
  min?: Limit;
  max?: Limit;
  inverse?: boolean;
  splitLine?: { show?: boolean };
  axisLabel?: Options & { formatter?: string | ((key: string) => string) };
}
export interface Legend extends Options {
  show?: boolean;
  selected?: Record<string, boolean>;
  data?: (string | { name: string })[];
}
export type Point = [number, number];
interface Tooltip extends Options {
  trigger?: string;
  show?: boolean;
  valueFormatter?: (value: unknown, index: number, maxDecimalPlaces?: number) => string;
  position?: (point: Point, data: unknown, element: unknown, rect: unknown, size: { contentSize: Point; viewSize: Point }) => number[];
}
export interface DashboardOption extends ChartNumberFormatOptions {
  animation?: boolean;
  color?: string[];
  backgroundColor?: string;
  aria?: { enabled?: boolean; label?: { description?: string } };
  grid?: Options;
  xAxis?: Axis | Axis[];
  yAxis?: Axis | Axis[];
  angleAxis?: Axis;
  radiusAxis?: Axis;
  tooltip?: Tooltip;
  legend?: Legend;
  series?: Series | Series[];
  polar?: { radius?: Length };
  radar?: { shape?: 'circle' | 'polygon'; indicator: { name: string; max: number; min?: number }[]; splitNumber: number; radius?: Length };
  visualMap?: Options & { min?: number; max?: number; pieces?: { gte: number; lt?: number; lte?: number; color: string }[]; inRange?: { color: string[] } };
}
export interface Datum {
  depth?: number;
  name?: string;
  value?: number | (string | number)[];
  children?: Datum[];
  itemStyle?: ItemStyle;
  emphasis?: { itemStyle?: ItemStyle };
}
export type Data = Datum | number | (number | string)[];
export const datum = (item: Data): Datum => typeof item === 'number' || Array.isArray(item) ? { value: item } : item;
export interface Shape {
  type: string;
  shape?: Partial<Record<'x'|'y'|'x1'|'x2'|'y1'|'y2'|'width'|'height'|'cx'|'cy'|'r',number>> & { points?: number[][] };
  style?: { fill?: string; stroke?: string; lineWidth?: number; opacity?: number };
  children?: Shape[];
  emphasis?: { style?: Shape['style'] };
}
interface MarkApi {
  coord(values: (string | number)[]): Point;
  size(values: Point): Point;
  value(index: number): string | number;
  visual(key: 'color'): string;
}
export interface Series extends Options {
  type?: 'line' | 'bar' | 'custom' | 'scatter' | 'gauge' | 'pie' | 'radar' | 'map' | 'treemap' | 'sunburst' | 'sankey' | 'funnel';
  name?: string;
  id?: string;
  stack?: string;
  data?: Data[];
  encode?: { x?: number | number[]; y?: number | number[]; tooltip?: number[]; itemName?: number };
  dimensions?: string[];
  tooltip?: Tooltip;
  itemStyle?: ItemStyle;
  emphasis?: Options & { itemStyle?: ItemStyle };
  itemPayload?: Options & { profiles?: number[][] };
  lineStyle?: Options & { width?: number };
  areaStyle?: { origin?: number; opacity?: number };
  symbolSize?: number | number[] | ((value: number[]) => number);
  large?: boolean;
  step?: 'start' | 'middle' | 'end' | boolean;
  radius?: Length | Length[];
  startAngle?: number;
  padAngle?: number;
  nodeAlign?: 'left' | 'right' | 'justify';
  links?: { source: string; target: string; value: number }[];
  labelLine?: { show?: boolean; length?: number; length2?: number; lineStyle?: Options };
  label?: Options & { show?: boolean; formatter?: string | ((item: Datum) => string) };
  detail?: Options & { formatter?: (value: number, maxDecimalPlaces?: number) => string };
  pointer?: Options & { show: boolean };
  renderItem?: (params: { itemPayload?: Options & { profiles?: number[][] }; dataIndex: number }, api: MarkApi) => Shape | undefined;
}
export type BarSeriesOption = Series;
export type CustomSeriesOption = Series;
export type ScatterSeriesOption = Series;
export type LineSeriesOption = Series;
export type PieSeriesOption = Series;
