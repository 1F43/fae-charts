/** Defines numeric series index fields for x summary, y summary, and min x delta. */

import { LinearRunCache } from './LinearRunCache.js';
import { requiredAt } from './arrayAccess.js';
import { readNumericSeries, type NumericSeriesData } from './NumericSeriesBuffer.js';

type Extrema = { min: number; max: number; positiveMin: number; positiveMax: number };
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
function includePoint(bounds: Bounds, x: number, y: number): void {
  bounds.minX = Math.min(bounds.minX, x);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxY = Math.max(bounds.maxY, y);
}
export interface NumericSeriesSummary {
  xSummary: Extrema;
  ySummary: Extrema;
  minXDelta: number;
  minLogXDelta: number;
  plotBounds: readonly Bounds[];
}
type Node = NumericSeriesSummary & {
  start: number;
  end: number;
  minimum: number;
  maximum: number;
  gaps: boolean;
  positiveX: boolean;
  positiveY: boolean;
  left?: Node;
  right?: Node;
};
const blockSize = 128;
const extrema = (): Extrema => ({ min: Infinity, max: -Infinity, positiveMin: Infinity, positiveMax: -Infinity });
const bounds = (): Bounds => ({ minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
const empty = (): NumericSeriesSummary => ({
  xSummary: extrema(),
  ySummary: extrema(),
  minXDelta: Infinity,
  minLogXDelta: Infinity,
  plotBounds: Array.from({ length: 4 }, bounds),
});
function add(summary: Extrema, value: number): void {
  if (!Number.isFinite(value)) return;
  summary.min = Math.min(summary.min, value);
  summary.max = Math.max(summary.max, value);
  if (value > 0) {
    summary.positiveMin = Math.min(summary.positiveMin, value);
    summary.positiveMax = Math.max(summary.positiveMax, value);
  }
}

/** Bounded block summaries and a hierarchy for screen-space selection. No rendering or scheduling. */
export class NumericSeriesIndex {
  private data: NumericSeriesData = { xValues: new Float64Array(), yValues: new Float64Array(), ownership: 'borrow' };
  private revision: number | undefined;
  private offset = 0;
  private blocks = new Map<number, Node>();
  private root: Node | undefined;
  private merges = new WeakMap<Node, WeakMap<Node, Node>>();
  private scanned = 0;
  private readonly runs = new LinearRunCache();
  get summary(): NumericSeriesSummary {
    return this.root ?? empty();
  }
  get diagnostics() {
    return { scannedPoints: this.scanned, blocks: this.blocks.size };
  }

  update(input: NumericSeriesData): { xValues: Float64Array; yValues: Float64Array } {
    const data = readNumericSeries(input),
      change = input.change;
    const incremental =
      change &&
      Number.isFinite(this.revision) &&
      change.previousRevision === this.revision &&
      input.revision !== this.revision &&
      change.kind !== 'reset' &&
      Number.isInteger(change.evicted) &&
      change.evicted >= 0 &&
      change.from >= 0 &&
      change.to >= change.from &&
      change.to <= data.xValues.length &&
      (change.kind !== 'updateRange' || data.xValues.length === this.data.xValues.length);
    if (!incremental) {
      this.blocks.clear();
      this.offset = 0;
    } else this.offset += change.evicted;
    this.data = { ...data, ownership: 'borrow', revision: input.revision };
    this.revision = input.revision;
    this.scanned = 0;
    const end = this.offset + data.xValues.length;
    const firstBlock = Math.floor(this.offset / blockSize),
      lastBlock = Math.floor((end - 1) / blockSize);
    for (const key of this.blocks.keys())
      if (key < firstBlock || key > lastBlock || !data.xValues.length) this.blocks.delete(key);
    for (let key = firstBlock; key <= lastBlock && data.xValues.length; key++) {
      const start = Math.max(this.offset, key * blockSize),
        stop = Math.min(end, (key + 1) * blockSize);
      const previous = this.blocks.get(key);
      // The first retained point loses its predecessor after eviction.
      const changed =
        !incremental ||
        (start < this.offset + change.to + 1 && stop > this.offset + change.from) ||
        (change.evicted > 0 && key === firstBlock);
      if (!previous || previous.start !== start || previous.end !== stop || changed)
        this.blocks.set(key, this.scan(start, stop));
    }
    const nodes = [...this.blocks.values()];
    this.root = this.build(nodes, 0, nodes.length);
    return data;
  }

  linearVertices(start: number, end: number, limit: number): number[] | null {
    if (!Number.isInteger(start) || !Number.isInteger(end) || end < start || !Number.isInteger(limit) || limit < 0)
      throw new RangeError('Linear selection requires ordered integer bounds and a nonnegative limit.');
    return this.runs.select(this.blocks, blockSize, this.offset, this.data.xValues, this.data.yValues, start, end, limit);
  }

  /** Chronological first/min/max/last per pixel; gaps and exact mode retain observations. */
  *select(
    start: number,
    end: number,
    xToPixel: (x: number) => number,
    options: { exact?: boolean; positiveX?: boolean; positiveY?: boolean } = {},
  ): Iterable<number> {
    if (!Number.isInteger(start) || !Number.isInteger(end) || end < start)
      throw new RangeError('Selection requires ordered integer bounds.');
    if (!this.root) return;
    const from = Math.max(0, start) + this.offset,
      to = Math.min(this.data.xValues.length, end) + this.offset;
    if (options.exact) {
      for (let i = from; i < to; i++) yield i - this.offset;
      return;
    }
    const xValues = this.data.xValues,
      offset = this.offset;
    function* visit(root: Node): Iterable<number> {
      const pending = [root];
      while (pending.length) {
        const node = pending.pop();
        if (!node) break;
        if (node.end <= from || node.start >= to) continue;
        if (
          !node.gaps &&
          (!options.positiveX || node.positiveX) &&
          (!options.positiveY || node.positiveY) &&
          node.start >= from &&
          node.end <= to
        ) {
          const firstX = xValues[node.start - offset],
            lastX = xValues[node.end - 1 - offset];
          if (firstX === undefined || lastX === undefined)
            throw new RangeError('Numeric index node is outside its data.');
          if (Math.floor(xToPixel(firstX)) === Math.floor(xToPixel(lastX))) {
            let previous = -1;
            for (const index of [node.start, node.minimum, node.maximum, node.end - 1].sort((a, b) => a - b)) {
              if (index >= node.start && index !== previous) yield index - offset;
              previous = index;
            }
            continue;
          }
        }
        if (node.left && node.right) {
          pending.push(node.right, node.left);
        } else
          for (let index = Math.max(from, node.start); index < Math.min(to, node.end); index++) yield index - offset;
      }
    }
    let first = -1,
      last = -1,
      min = -1,
      max = -1,
      pixel = NaN;
    const y = this.data.yValues;
    let minimumValue = Infinity,
      maximumValue = -Infinity;
    function* flush(): Iterable<number> {
      if (first < 0) return;
      let previous = -1;
      for (const i of [first, min, max, last].sort((a, b) => a - b)) {
        if (i !== previous) yield i;
        previous = i;
      }
      first = -1;
    }
    for (const i of visit(this.root)) {
      const x = xValues[i],
        value = y[i];
      if (x === undefined || value === undefined) throw new RangeError('Numeric selection is outside its data.');
      const nextPixel = Math.floor(xToPixel(x));
      if (
        !Number.isFinite(value) ||
        !Number.isFinite(nextPixel) ||
        (options.positiveY && value <= 0) ||
        (options.positiveX && x <= 0)
      ) {
        yield* flush();
        yield i;
        continue;
      }
      if (first >= 0 && nextPixel !== pixel) yield* flush();
      if (first < 0) {
        first = min = max = i;
        minimumValue = maximumValue = value;
        pixel = nextPixel;
      }
      last = i;
      if (value < minimumValue) {
        min = i;
        minimumValue = value;
      }
      if (value > maximumValue) {
        max = i;
        maximumValue = value;
      }
    }
    yield* flush();
  }

  dispose(): void {
    this.blocks.clear();
    this.root = undefined;
    this.data = { xValues: new Float64Array(), yValues: new Float64Array(), ownership: 'borrow' };
    this.revision = undefined;
    this.offset = 0;
  }
  private scan(start: number, end: number): Node {
    const node: Node = {
      ...empty(),
      start,
      end,
      minimum: -1,
      maximum: -1,
      gaps: false,
      positiveX: true,
      positiveY: true,
    };
    const { xValues: x, yValues: y } = this.data;
    const linearBounds = requiredAt(node.plotBounds, 0),
      logXBounds = requiredAt(node.plotBounds, 1);
    const logYBounds = requiredAt(node.plotBounds, 2),
      logXYBounds = requiredAt(node.plotBounds, 3);
    let minimumValue = Infinity,
      maximumValue = -Infinity;
    let previousX = x[start - this.offset - 1] ?? NaN;
    let previousLog = Math.log10(previousX);
    for (let absolute = start; absolute < end; absolute++) {
      this.scanned++;
      const i = absolute - this.offset,
        value = y[i],
        xValue = x[i];
      if (value === undefined || xValue === undefined) throw new RangeError('Numeric scan is outside its data.');
      add(node.xSummary, xValue);
      add(node.ySummary, value);
      node.positiveX &&= xValue > 0;
      node.positiveY &&= value > 0;
      if (!Number.isFinite(value)) node.gaps = true;
      else {
        if (node.minimum < 0 || value < minimumValue) {
          node.minimum = absolute;
          minimumValue = value;
        }
        if (node.maximum < 0 || value > maximumValue) {
          node.maximum = absolute;
          maximumValue = value;
        }
        includePoint(linearBounds, xValue, value);
        if (xValue > 0) includePoint(logXBounds, xValue, value);
        if (value > 0) includePoint(logYBounds, xValue, value);
        if (xValue > 0 && value > 0) includePoint(logXYBounds, xValue, value);
      }
      const currentLog = Math.log10(xValue);
      if (i > 0) {
        const delta = xValue - previousX,
          log = currentLog - previousLog;
        if (delta > 0) node.minXDelta = Math.min(node.minXDelta, delta);
        if (log > 0) node.minLogXDelta = Math.min(node.minLogXDelta, log);
      }
      previousX = xValue;
      previousLog = currentLog;
    }
    return node;
  }
  private build(nodes: Node[], from: number, to: number): Node | undefined {
    if (from === to) return;
    if (to - from === 1) return nodes[from];
    const middle = (from + to) >>> 1,
      left = this.build(nodes, from, middle),
      right = this.build(nodes, middle, to);
    if (!left || !right) throw new RangeError('Incomplete numeric index tree.');
    const cached = this.merges.get(left)?.get(right);
    if (cached) return cached;
    const y = this.data.yValues,
      choose = (a: number, b: number, min: boolean) =>
        a < 0
          ? b
          : b < 0
            ? a
            : (
                  min
                    ? requiredAt(y, a - this.offset) <= requiredAt(y, b - this.offset)
                    : requiredAt(y, a - this.offset) >= requiredAt(y, b - this.offset)
                )
              ? a
              : b;
    const merged: Node = {
      ...empty(),
      start: left.start,
      end: right.end,
      left,
      right,
      minimum: choose(left.minimum, right.minimum, true),
      maximum: choose(left.maximum, right.maximum, false),
      gaps: left.gaps || right.gaps,
      positiveX: left.positiveX && right.positiveX,
      positiveY: left.positiveY && right.positiveY,
      minXDelta: Math.min(left.minXDelta, right.minXDelta),
      minLogXDelta: Math.min(left.minLogXDelta, right.minLogXDelta),
    };
    for (const key of ['xSummary', 'ySummary'] as const)
      for (const field of ['min', 'max', 'positiveMin', 'positiveMax'] as const)
        merged[key][field] =
          field.endsWith('Min') || field === 'min'
            ? Math.min(left[key][field], right[key][field])
            : Math.max(left[key][field], right[key][field]);
    for (let i = 0; i < 4; i++) {
      const bounds = requiredAt(merged.plotBounds, i),
        leftBounds = requiredAt(left.plotBounds, i),
        rightBounds = requiredAt(right.plotBounds, i);
      for (const field of ['minX', 'maxX', 'minY', 'maxY'] as const)
        bounds[field] = field.startsWith('min')
          ? Math.min(leftBounds[field], rightBounds[field])
          : Math.max(leftBounds[field], rightBounds[field]);
    }
    let rights = this.merges.get(left);
    if (!rights) this.merges.set(left, (rights = new WeakMap()));
    rights.set(right, merged);
    return merged;
  }
}
