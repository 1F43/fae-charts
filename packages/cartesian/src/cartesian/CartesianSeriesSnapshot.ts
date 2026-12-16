/** Defines cartesian series snapshot fields for previous. */

import type { CartesianNormalizationEntry, PreparedCartesianSeries } from './CartesianData.js';
import { isOhlcSeries, type CartesianChartOptions } from './CartesianTypes.js';

export function normalizationCache(options: CartesianChartOptions, series: readonly PreparedCartesianSeries[]) {
  const next = new Map<string, CartesianNormalizationEntry>();
  options.series.forEach((item, index) => {
    const revision = item.numericData?.revision ?? item.dataRevision;
    const data = item.numericData ?? item.data;
    if (data && revision !== undefined && Number.isFinite(revision)) {
      next.set(item.id, { data: new WeakSet([data]), revision, series: series[index]! });
    }
  });
  return next;
}

export function retainSeries(item: CartesianChartOptions['series'][number], prepared: PreparedCartesianSeries) {
  if (isOhlcSeries(item)) return { ...item, data: prepared.ohlc ?? [] };
  const { data: _data, numericData: _numeric, ...metadata } = item;
  const { xValues, yValues } = prepared;
  return { ...metadata, numericData: { xValues, yValues, ownership: 'borrow' as const } };
}

export function retainOptions(options: CartesianChartOptions, series: readonly PreparedCartesianSeries[]): CartesianChartOptions {
  return { ...options, series: options.series.map((item, index) => retainSeries(item, series[index]!)) };
}

export function samePreparedSeries(
  previous: readonly PreparedCartesianSeries[],
  next: readonly PreparedCartesianSeries[],
): boolean {
  if (previous.length !== next.length) return false;
  return next.every((item, index) => {
    const old = previous[index]!;
    const metadata = (value: PreparedCartesianSeries) => {
      const { xValues, yValues, xSummary, ySummary, minXDelta, minLogXDelta, plotBounds, numericIndex, ohlc, ...rest } =
        value;
      return rest;
    };
    const oldMetadata = metadata(old),
      newMetadata = metadata(item);
    const keys = new Set([...Object.keys(oldMetadata), ...Object.keys(newMetadata)] as (keyof typeof oldMetadata)[]);
    for (const key of keys) if (!Object.is(oldMetadata[key], newMetadata[key])) return false;
    if (old.ohlc !== item.ohlc && (old.ohlc || item.ohlc)) {
      if (!old.ohlc || !item.ohlc || old.ohlc.length !== item.ohlc.length) return false;
      if (
        item.ohlc.some((bar, i) => {
          const prior = old.ohlc![i]!;
            return prior.open !== bar.open || prior.high !== bar.high || prior.low !== bar.low || prior.volume !== bar.volume;
        })
      )
        return false;
    }
    return sameValues(old.xValues, item.xValues) && sameValues(old.yValues, item.yValues);
  });
}

function sameValues(previous: Float64Array, next: Float64Array): boolean {
  if (previous === next) return true;
  if (previous.length !== next.length) return false;
  for (let index = 0; index < next.length; index++) {
    if (!Object.is(previous[index], next[index])) return false;
  }
  return true;
}
