/** Defines OHLC, up color, and down color used by cartesian data. */

import { type NumericScaleType, NumericSeriesIndex, readNumericSeries, requiredAt } from '@fae-suite/charts-core';
import { validOhlc } from '../ohlc/observations.js';
import { cartesianSeriesColor, isOhlcSeries, type CartesianLineSeries, type CartesianOhlcSeries, type CartesianSeries, type OhlcPoint } from './CartesianTypes.js';

export interface NormalizedCartesianSeries extends Omit<CartesianLineSeries, 'data' | 'numericData' | 'type'> {
  type?: CartesianSeries['type'];
  ohlc?: readonly OhlcPoint[];
  upColor?: string;
  downColor?: string;
  candleStyle?: CartesianOhlcSeries['candleStyle'];
  volume?: CartesianOhlcSeries['volume'];
  xValues: Float64Array;
  yValues: Float64Array;
}

/** Internal preparation extends, rather than changes, the public numeric input. */
export interface PreparedCartesianSeries extends NormalizedCartesianSeries {
  numericIndex?: NumericSeriesIndex;
  xSummary: CartesianValueSummary;
  ySummary: CartesianValueSummary;
  minXDelta: number;
  minLogXDelta: number;
  /** Bounds of renderable observations for linear/log axis combinations. */
  plotBounds: readonly CartesianPlotBounds[];
}

export interface CartesianPlotBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface CartesianValueSummary {
  min: number;
  max: number;
  positiveMin: number;
  positiveMax: number;
}

export interface CartesianNormalizationEntry {
  data: WeakSet<object>;
  revision: number;
  series: PreparedCartesianSeries;
}

/** Copies public point objects into compact, sorted numeric storage once per update. */
export function normalizeCartesianSeries(
  series: readonly CartesianSeries[],
  previous?: ReadonlyMap<string, CartesianNormalizationEntry>,
): PreparedCartesianSeries[] {
  const ids = new Set<string>();
  for (const item of series) {
    if (typeof item.id !== 'string' || !item.id.trim() || ids.has(item.id)) {
      throw new Error(`Cartesian series IDs must be nonempty and unique: ${String(item.id)}`);
    }
    ids.add(item.id);
  }
  return series.map((item) => {
    if (isOhlcSeries(item)) {
      const { data, ...metadata } = item;
      const color = cartesianSeriesColor(item);
      const cached = previous?.get(item.id);
      if (cached?.series.ohlc && cached.data.has(data) && cached.revision === item.dataRevision) {
        return { ...cached.series, ...metadata, upColor: item.upColor, downColor: item.downColor, color };
      }
      const ohlc = data.filter(validOhlc).map(({ time, open, high, low, close, volume }) => ({
        time, open, high, low, close, ...(volume === undefined ? {} : { volume }),
      }));
      ohlc.sort((a, b) => a.time - b.time);
      return prepareCartesianSeries({ ...metadata, color, ohlc,
        xValues: Float64Array.from(ohlc, bar => bar.time), yValues: Float64Array.from(ohlc, bar => bar.close),
      });
    }
    if (item.data && item.numericData) throw new Error('Supply either Cartesian data or numericData.');
    if (item.numericData) {
      const { data: _data, numericData, ...metadata } = item;
      const cached = previous?.get(item.id);
      if (
        Number.isFinite(numericData.revision) &&
        cached?.data.has(numericData) &&
        cached.revision === numericData.revision
      ) {
        return { ...cached.series, ...metadata };
      }
      return prepareCartesianSeries({
        ...metadata,
        dataRevision: numericData.revision ?? metadata.dataRevision,
        ...readNumericSeries(numericData),
      });
    }
    const cached = previous?.get(item.id);
    if (
      Number.isFinite(item.dataRevision) &&
      item.data &&
      cached?.data.has(item.data) && !cached.series.ohlc &&
      cached.revision === item.dataRevision
    ) {
      const { data: _data, numericData: _numeric, ...metadata } = item;
      const { xValues, yValues, xSummary, ySummary, minXDelta, minLogXDelta, plotBounds, numericIndex } = cached.series;
      return { ...metadata, xValues, yValues, xSummary, ySummary, minXDelta, minLogXDelta, plotBounds, numericIndex };
    }
    let validCount = 0;
    let sorted = true;
    let previousX = Number.NEGATIVE_INFINITY;
    for (const point of item.data ?? []) {
      if (!Number.isFinite(point.x)) continue;
      if (point.x < previousX) sorted = false;
      previousX = point.x;
      validCount += 1;
    }
    const xValues = new Float64Array(validCount);
    const yValues = new Float64Array(validCount);
    if (sorted) {
      let target = 0;
      for (const point of item.data ?? []) {
        if (!Number.isFinite(point.x)) continue;
        xValues[target] = point.x;
        yValues[target] = Number.isFinite(point.y) ? point.y : Number.NaN;
        target += 1;
      }
    } else {
      const ordered = (item.data ?? [])
        .filter((point) => Number.isFinite(point.x))
        .sort((left, right) => left.x - right.x);
      for (let index = 0; index < ordered.length; index += 1) {
        xValues[index] = requiredAt(ordered, index).x;
        yValues[index] = Number.isFinite(requiredAt(ordered, index).y) ? requiredAt(ordered, index).y : Number.NaN;
      }
    }
    const { data: _data, numericData: _numeric, ...metadata } = item;
    return prepareCartesianSeries({ ...metadata, xValues, yValues });
  });
}

/** Also accepts the original public normalized-series shape from direct renderers. */
export function prepareCartesianSeries(item: NormalizedCartesianSeries): PreparedCartesianSeries {
  const prepared = item as Partial<PreparedCartesianSeries>;
  if (
    prepared.xSummary &&
    prepared.ySummary &&
    prepared.plotBounds &&
    prepared.minXDelta !== undefined &&
    prepared.minLogXDelta !== undefined
  )
    return item as PreparedCartesianSeries;
  const { xValues, yValues } = item;
  const xSummary = emptySummary();
  const ySummary = emptySummary();
  const bounds = (): CartesianPlotBounds => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const linearBounds = bounds(),
    logXBounds = bounds(),
    logYBounds = bounds(),
    logXYBounds = bounds();
  const plotBounds = [linearBounds, logXBounds, logYBounds, logXYBounds];
  let minXDelta = Number.POSITIVE_INFINITY;
  let minLogXDelta = Number.POSITIVE_INFINITY;
  let previousLogX = Number.NaN;
  let previousX = Number.NaN;
  for (let index = 0; index < xValues.length; index += 1) {
    const x = xValues[index],
      y = yValues[index];
    if (x === undefined || y === undefined)
      throw new RangeError('Cartesian numeric coordinates must have matching lengths.');
    addSummary(xSummary, x);
    addSummary(ySummary, y);
    const price = item.ohlc?.[index];
    if (price) {
      addSummary(ySummary, price.low);
      addSummary(ySummary, price.high);
      addSummary(ySummary, price.open);
    }
    if (Number.isFinite(y)) {
      addPlotBounds(linearBounds, x, y);
      if (x > 0) addPlotBounds(logXBounds, x, y);
      if (y > 0) addPlotBounds(logYBounds, x, y);
      if (x > 0 && y > 0) addPlotBounds(logXYBounds, x, y);
    }
    const delta = x - previousX;
    if (delta > 0) minXDelta = Math.min(minXDelta, delta);
    previousX = x;
    const logX = x > 0 ? Math.log10(x) : Number.NaN;
    const logDelta = logX - previousLogX;
    if (logDelta > 0) minLogXDelta = Math.min(minLogXDelta, logDelta);
    previousLogX = logX;
  }
  return { ...item, xSummary, ySummary, minXDelta, minLogXDelta, plotBounds };
}

function emptySummary(): CartesianValueSummary {
  return { min: Infinity, max: -Infinity, positiveMin: Infinity, positiveMax: -Infinity };
}

function addPlotBounds(bounds: CartesianPlotBounds, x: number, y: number): void {
  bounds.minX = Math.min(bounds.minX, x);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxY = Math.max(bounds.maxY, y);
}

function addSummary(summary: CartesianValueSummary, value: number): void {
  if (!Number.isFinite(value)) return;
  summary.min = Math.min(summary.min, value);
  summary.max = Math.max(summary.max, value);
  if (value > 0) {
    summary.positiveMin = Math.min(summary.positiveMin, value);
    summary.positiveMax = Math.max(summary.positiveMax, value);
  }
}

/** End is exclusive. Both bounds include duplicate observations at the edge. */
export function findNumericRange(values: Float64Array, first: number, second: number): { start: number; end: number } {
  return { start: numericBound(values, Math.min(first, second), false), end: numericBound(values, Math.max(first, second), true) };
}

function numericBound(values: Float64Array, target: number, upper: boolean): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);
    if (requiredAt(values, middle) < target || (upper && values[middle] === target)) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function* summaryValues(summary: CartesianValueSummary, type: NumericScaleType): Iterable<number> {
  yield type === 'log' ? summary.positiveMin : summary.min;
  yield type === 'log' ? summary.positiveMax : summary.max;
}

export function findNearestNumericIndex(values: Float64Array, target: number): number {
  if (values.length === 0) return -1;
  let low = 0;
  let high = values.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    if (requiredAt(values, middle) < target) low = middle + 1;
    else high = middle - 1;
  }
  if (low <= 0) return 0;
  if (low >= values.length) return values.length - 1;
  return Math.abs(requiredAt(values, low) - target) < Math.abs(requiredAt(values, low - 1) - target) ? low : low - 1;
}

export function isValueValidForScale(value: number, type: NumericScaleType): boolean {
  return Number.isFinite(value) && (type !== 'log' || value > 0);
}
