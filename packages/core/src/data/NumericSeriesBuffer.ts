/** Provides numeric series data, numeric series change, and numeric series source for numeric series buffer. */

import { requiredAt } from './arrayAccess.js';
/** Sorted numeric input. Borrowed views are valid until the owner's next publication. */
export interface NumericSeriesData {
  xValues: Float64Array;
  yValues: Float64Array;
  ownership: 'copy' | 'borrow';
  revision?: number;
  /** Delta from the immediately preceding publication; omitted inputs mean replacement. */
  change?: NumericSeriesChange;
}

export interface NumericSeriesChange {
  previousRevision: number;
  kind: 'reset' | 'append' | 'updateRange' | 'evict';
  /** Changed interval in the new chronological view, end exclusive. */
  from: number;
  to: number;
  evicted: number;
}

export interface NumericSeriesSource {
  getSnapshot(): NumericSeriesData;
  subscribe(listener: () => void): () => void;
}
const validatedView = Symbol('validatedNumericView');

/** Fixed-capacity chronological numeric storage. No timers, rendering or application dependencies. */
export class NumericSeriesBuffer implements NumericSeriesSource {
  private x: Float64Array;
  private y: Float64Array;
  private head = 0;
  private count = 0;
  private revision = 0;
  private depth = 0;
  private dirty = false;
  private pendingFrom = Infinity;
  private pendingTo = 0;
  private pendingEvicted = 0;
  private pendingReset = false;
  private pendingAppend = true;
  private disposed = false;
  private listeners = new Set<() => void>();
  private snapshot: NumericSeriesData;

  constructor(readonly capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 0x3fffffff)
      throw new Error('Numeric capacity must be a positive bounded integer.');
    // Mirrored rings expose chronological contiguous views without copying on FIFO eviction.
    this.x = new Float64Array(capacity * 2);
    this.y = new Float64Array(capacity * 2);
    this.snapshot = this.view();
  }

  get length(): number {
    return this.count;
  }
  get retainedBytes(): number {
    return this.x.byteLength + this.y.byteLength;
  }
  getSnapshot = (): NumericSeriesData => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Copy when a snapshot must outlive the next mutation. */
  copySnapshot(): NumericSeriesData {
    const data = this.snapshot;
    return { ...data, ownership: 'copy', xValues: data.xValues.slice(), yValues: data.yValues.slice() };
  }

  append(x: number, y: number): void {
    this.assertActive();
    if (!Number.isFinite(x) || (this.count && x < requiredAt(this.x, this.head + this.count - 1)))
      throw new Error('Numeric X values must be finite and nondecreasing.');
    const index = (this.head + this.count) % this.capacity;
    this.write(index, x, y);
    const evicted = this.count === this.capacity;
    if (evicted) this.head = (this.head + 1) % this.capacity;
    else this.count++;
    this.changed(this.count - 1, this.count, evicted ? 1 : 0, true);
  }

  appendMany(xValues: ArrayLike<number>, yValues: ArrayLike<number>): void {
    this.validate(xValues, yValues, this.count ? requiredAt(this.x, this.head + this.count - 1) : -Infinity);
    const x = xValues instanceof Float64Array && xValues.buffer === this.x.buffer ? xValues.slice() : xValues;
    const y = yValues instanceof Float64Array && yValues.buffer === this.y.buffer ? yValues.slice() : yValues;
    this.batch(() => {
      for (let i = 0; i < x.length; i++) this.append(requiredAt(x, i), requiredAt(y, i));
    });
  }

  replace(xValues: ArrayLike<number>, yValues: ArrayLike<number>): void {
    this.assertActive();
    this.validate(xValues, yValues, -Infinity);
    // Copy overlapping input before resetting the ring.
    const start = Math.max(0, xValues.length - this.capacity);
    const x = new Float64Array(xValues.length - start);
    const y = new Float64Array(yValues.length - start);
    for (let i = 0; i < x.length; i++) {
      x[i] = requiredAt(xValues, start + i);
      y[i] = requiredAt(yValues, start + i);
    }
    this.batch(() => {
      this.pendingReset = true;
      this.head = 0;
      this.count = 0;
      this.x.fill(0);
      this.y.fill(0);
      for (let i = 0; i < x.length; i++) this.append(requiredAt(x, i), requiredAt(y, i));
      this.changed();
    });
  }

  updateLast(y: number): void {
    if (!this.count) throw new Error('Cannot update an empty numeric series.');
    this.updateRange(this.count - 1, [y]);
  }

  /** Correct Y values without changing chronological X identity. NaN represents a gap. */
  updateRange(start: number, values: ArrayLike<number>): void {
    this.assertActive();
    if (!Number.isInteger(start) || start < 0 || start + values.length > this.count)
      throw new Error('Numeric update range is outside retained data.');
    // Stage aliased values so a wrapped range cannot overwrite its own input.
    const input = values instanceof Float64Array && values.buffer === this.y.buffer ? values.slice() : values;
    for (let i = 0; i < input.length; i++) {
      const index = (this.head + start + i) % this.capacity;
      this.write(index, requiredAt(this.x, index), requiredAt(input, i));
    }
    if (input.length) this.changed(start, start + input.length);
  }

  /** Coalesce publication; mutations before a callback error are still published. */
  batch(action: () => void): void {
    this.assertActive();
    this.depth++;
    try {
      action();
    } finally {
      if (--this.depth === 0) this.publish();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.head = 0;
    this.count = 0;
    this.x = new Float64Array(0);
    this.y = new Float64Array(0);
    this.pendingReset = true;
    this.changed();
    this.publish();
    this.listeners.clear();
  }

  private write(index: number, x: number, y: number): void {
    this.x[index] = this.x[index + this.capacity] = x;
    this.y[index] = this.y[index + this.capacity] = Number.isFinite(y) ? y : NaN;
  }
  private validate(x: ArrayLike<number>, y: ArrayLike<number>, previous: number): void {
    if (x.length !== y.length) throw new Error('Numeric X/Y lengths must match.');
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(requiredAt(x, i)) || requiredAt(x, i) < previous)
        throw new Error('Numeric X values must be finite and nondecreasing.');
      previous = requiredAt(x, i);
    }
  }
  private assertActive(): void {
    if (this.disposed) throw new Error('Numeric series is disposed.');
  }
  private changed(from = 0, to = this.count, evicted = 0, append = false): void {
    this.pendingFrom = Math.min(Math.max(0, this.pendingFrom - evicted), from);
    this.pendingTo = Math.max(Math.max(0, this.pendingTo - evicted), to);
    this.pendingEvicted += evicted;
    this.pendingAppend &&= append;
    this.dirty = true;
    if (!this.depth) this.publish();
  }
  private view(): NumericSeriesData {
    const data: NumericSeriesData = {
      xValues: this.x.subarray(this.head, this.head + this.count),
      yValues: this.y.subarray(this.head, this.head + this.count),
      ownership: 'borrow',
      revision: this.revision,
    };
    Object.defineProperty(data, validatedView, { value: true });
    return data;
  }
  private publish(): void {
    if (!this.dirty) return;
    const change: NumericSeriesChange = {
      previousRevision: this.revision,
      kind: this.pendingReset ? 'reset' : this.pendingEvicted ? 'evict' : this.pendingAppend ? 'append' : 'updateRange',
      from: this.pendingReset ? 0 : this.pendingFrom,
      to: this.pendingReset ? this.count : this.pendingTo,
      evicted: this.pendingEvicted,
    };
    this.dirty = false;
    this.revision++;
    this.snapshot = this.view();
    this.snapshot.change = change;
    this.pendingFrom = Infinity;
    this.pendingTo = 0;
    this.pendingEvicted = 0;
    this.pendingReset = false;
    this.pendingAppend = true;
    for (const listener of this.listeners) listener();
  }
}

/** Validate before borrowing. The host publishes a new revision after any mutation. */
export function readNumericSeries(data: NumericSeriesData): { xValues: Float64Array; yValues: Float64Array } {
  const { xValues, yValues } = data;
  if (!(xValues instanceof Float64Array) || !(yValues instanceof Float64Array) || xValues.length !== yValues.length)
    throw new Error('Numeric input requires equal-length Float64Array columns.');
  if (data.ownership !== 'copy' && data.ownership !== 'borrow')
    throw new Error('Numeric ownership must be copy or borrow.');
  if (!Object.hasOwn(data, validatedView)) {
    for (let i = 0; i < xValues.length; i++) {
      if (!Number.isFinite(requiredAt(xValues, i)) || (i > 0 && requiredAt(xValues, i) < requiredAt(xValues, i - 1)))
        throw new Error('Numeric X values must be finite and nondecreasing.');
    }
  }
  return data.ownership === 'borrow' ? { xValues, yValues } : { xValues: xValues.slice(), yValues: yValues.slice() };
}
