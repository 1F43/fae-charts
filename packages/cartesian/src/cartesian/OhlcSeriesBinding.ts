/** Connects price data to the Cartesian open, high, low, and close series renderer. */

import { requiredAt, type DataSnapshot } from '@fae-suite/charts-core';
import { normalizeCartesianSeries, prepareCartesianSeries, type PreparedCartesianSeries } from './CartesianData.js';
import { cartesianSeriesColor, type CartesianOhlcSeries, type OhlcPoint } from './CartesianTypes.js';
import { validOhlc } from '../ohlc/observations.js';

const blockSize = 256;

export class OhlcSeriesBinding {
  private bars: OhlcPoint[] = [];
  private previous?: PreparedCartesianSeries;
  private revision?: number;
  private aligned = false;
  private blocks: Pick<PreparedCartesianSeries, 'ySummary' | 'plotBounds'>[] = [];

  update(input: CartesianOhlcSeries, snapshot: DataSnapshot<OhlcPoint>): PreparedCartesianSeries {
    const prior = this.previous;
    const change = snapshot.change;
    if (!prior || !this.aligned || !change || change.kind !== 'updateRange' ||
      this.revision !== change.previousRevision || snapshot.data.length !== this.bars.length ||
      !Number.isInteger(change.from) || !Number.isInteger(change.to) ||
      change.from < 0 || change.to < change.from || change.to > this.bars.length) return this.reset(input, snapshot);
    for (let i = change.from; i < change.to; i++) {
      const row = requiredAt(snapshot.data, i);
      if (row.time !== prior.xValues[i] || !validOhlc(row)) return this.reset(input, snapshot);
    }
    for (let i = change.from; i < change.to; i++) {
      const row = requiredAt(snapshot.data, i);
      this.bars[i] = { ...row };
      prior.yValues[i] = row.close;
    }
    const firstBlock = this.blocks.length ? Math.floor(change.from / blockSize) : 0;
    const endBlock = Math.ceil((this.blocks.length ? change.to : this.bars.length) / blockSize);
    for (let block = firstBlock; block < endBlock; block++) {
      const start = block * blockSize, end = Math.min(start + blockSize, this.bars.length);
      const { ySummary, plotBounds } = prepareCartesianSeries({
        id: prior.id, name: prior.name, color: prior.color, ohlc: this.bars.slice(start, end),
        xValues: prior.xValues.subarray(start, end), yValues: prior.yValues.subarray(start, end),
      });
      this.blocks[block] = { ySummary, plotBounds };
    }
    const ySummary = { min: Infinity, max: -Infinity, positiveMin: Infinity, positiveMax: -Infinity };
    const plotBounds = Array.from({ length: 4 }, () => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }));
    for (const block of this.blocks) {
      const y = block.ySummary;
      ySummary.min = Math.min(ySummary.min, y.min);
      ySummary.max = Math.max(ySummary.max, y.max);
      ySummary.positiveMin = Math.min(ySummary.positiveMin, y.positiveMin);
      ySummary.positiveMax = Math.max(ySummary.positiveMax, y.positiveMax);
      block.plotBounds.forEach((b, i) => {
        const bounds = requiredAt(plotBounds, i);
        bounds.minX = Math.min(bounds.minX, b.minX); bounds.maxX = Math.max(bounds.maxX, b.maxX);
        bounds.minY = Math.min(bounds.minY, b.minY); bounds.maxY = Math.max(bounds.maxY, b.maxY);
      });
    }
    this.revision = snapshot.revision;
    const { data: _data, ...metadata } = input;
    this.previous = { ...prior, ...metadata, color: cartesianSeriesColor(input), ySummary, plotBounds, dataRevision: snapshot.revision };
    return this.previous;
  }

  private reset(input: CartesianOhlcSeries, snapshot: DataSnapshot<OhlcPoint>) {
    const prepared = requiredAt(normalizeCartesianSeries([{ ...input, data: snapshot.data, dataRevision: snapshot.revision }]), 0);
    this.bars = [...(prepared.ohlc ?? [])];
    this.aligned = this.bars.length === snapshot.data.length && this.bars.every((row, i) => row.time === snapshot.data[i]?.time);
    this.revision = snapshot.revision;
    this.blocks = [];
    this.previous = { ...prepared, ohlc: this.bars };
    return this.previous;
  }
}
