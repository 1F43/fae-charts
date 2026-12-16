/** Visits the line samples needed to draw the visible Cartesian domain. */

import { NumericSeriesIndex, requiredAt, type NumericScale } from '@fae-suite/charts-core';
import { isValueValidForScale, type PreparedCartesianSeries } from './CartesianData.js';

export function visitLineSamples(
  item: PreparedCartesianSeries,
  start: number,
  end: number,
  xScale: NumericScale,
  yScale: NumericScale,
  width: number,
  reduce: boolean,
  append: (index: number) => void,
  gap: () => void,
): void {
  const { xValues, yValues } = item;
  const valid = (x: number, y: number) =>
    isValueValidForScale(x, xScale.type) && isValueValidForScale(y, yScale.type);
  const useBlocks = reduce && end - start >= width * 128;
  if (reduce && !useBlocks && item.numericIndex && xScale.type === 'linear' && yScale.type === 'linear') {
    const vertices = item.numericIndex.linearVertices(start, end, width);
    if (vertices) {
      for (const i of vertices) append(i);
      return;
    }
  }
  if (useBlocks && !item.numericIndex && Number.isFinite(item.dataRevision)) {
    item.numericIndex = new NumericSeriesIndex();
    item.numericIndex.update({ xValues, yValues, ownership: 'borrow', revision: item.dataRevision });
  }
  if (useBlocks && item.numericIndex) {
    for (const i of item.numericIndex.select(start, end, x => xScale.toPixel(x), {
      positiveX: xScale.type === 'log',
      positiveY: yScale.type === 'log',
    })) {
      if (valid(requiredAt(xValues, i), requiredAt(yValues, i))) append(i);
      else gap();
    }
    return;
  }

  let pixel = NaN;
  let first = -1, low = -1, high = -1, last = -1;
  let minY = Infinity, maxY = -Infinity;
  function flush() {
    if (first < 0) return;
    append(first);
    const earlier = Math.min(low, high);
    const later = Math.max(low, high);
    if (earlier > first && earlier < last) append(earlier);
    if (later !== earlier && later > first && later < last) append(later);
    if (last !== first) append(last);
    first = -1;
  }
  for (let i = start; i < end; i++) {
    const x = requiredAt(xValues, i);
    const y = requiredAt(yValues, i);
    if (!valid(x, y)) {
      flush();
      gap();
    } else if (!reduce) {
      append(i);
    } else {
      const column = Math.floor(xScale.toPixel(x));
      if (column !== pixel) flush();
      if (first < 0) {
        pixel = column;
        first = low = high = i;
        minY = maxY = y;
      } else if (y < minY) {
        minY = y;
        low = i;
      } else if (y > maxY) {
        maxY = y;
        high = i;
      }
      last = i;
    }
  }
  flush();
}
