/** Checks that numeric series index updates only changed blocks and removes extrema after corrections and FIFO eviction. */

import { expect, it } from 'vitest';
import { NumericSeriesBuffer } from '@fae-suite/charts-core';
import { NumericSeriesIndex } from '@fae-suite/charts-core';

it('updates only changed blocks and removes extrema after corrections and FIFO eviction', () => {
  const buffer = new NumericSeriesBuffer(1024),
    index = new NumericSeriesIndex();
  for (let i = 0; i < 1024; i++) buffer.append(i, i === 0 ? -10000 : Math.sin(i));
  index.update(buffer.getSnapshot());
  buffer.updateLast(10000);
  index.update(buffer.getSnapshot());
  expect(index.diagnostics.scannedPoints).toBeLessThanOrEqual(256);
  expect(index.summary.ySummary.max).toBe(10000);
  buffer.updateLast(0);
  index.update(buffer.getSnapshot());
  expect(index.summary.ySummary.max).toBeLessThanOrEqual(1);
  for (let i = 1024; i < 1400; i++) {
    buffer.append(i, Math.sin(i));
    index.update(buffer.getSnapshot());
    const y = buffer.getSnapshot().yValues;
    expect(index.summary.ySummary.min).toBe(Math.min(...y));
    expect(index.summary.ySummary.max).toBe(Math.max(...y));
    expect(index.summary.xSummary.min).toBe(i - 1023);
    expect(index.diagnostics.scannedPoints).toBeLessThanOrEqual(384);
    expect(index.diagnostics.blocks).toBeLessThanOrEqual(9);
  }
  buffer.batch(() => {
    buffer.updateRange(0, [30, 20]);
    buffer.append(1400, -90);
  });
  index.update(buffer.getSnapshot());
  expect(index.summary.ySummary.min).toBe(-90);
  expect(index.summary.ySummary.max).toBe(20);
  buffer.dispose();
  index.update(buffer.getSnapshot());
  expect(index.diagnostics.blocks).toBe(0);
});

it('rebuilds on skipped publications and preserves gaps and extrema in screen-space selection', () => {
  const buffer = new NumericSeriesBuffer(20000),
    index = new NumericSeriesIndex();
  buffer.appendMany(
    Float64Array.from({ length: 20000 }, (_, i) => i),
    Float64Array.from({ length: 20000 }, (_, i) => Math.sin(i)),
  );
  index.update(buffer.getSnapshot());
  buffer.updateRange(35, [1000]);
  buffer.updateRange(400, [NaN]);
  index.update(buffer.getSnapshot());
  const selected = [...index.select(0, 20000, (x) => x / 100)];
  expect(selected).toContain(35);
  expect(selected).toContain(400);
  expect(selected.length).toBeLessThan(820);
  expect([...index.select(0, 20000, (x) => x / 100, { exact: true })]).toHaveLength(20000);
  index.dispose();
  buffer.dispose();
});
