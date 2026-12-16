/** Tracks available data and evictions so consumers can read the current window as a snapshot. */

import { requiredAt } from './arrayAccess.js';
export interface DataSnapshot<T> {
  readonly revision: number;
  readonly data: readonly T[];
  readonly change?: { previousRevision: number; kind: 'reset' | 'updateRange'; from: number; to: number };
}
export interface DataSource<T> {
  getSnapshot(): DataSnapshot<T>;
  subscribe(listener: () => void): () => void;
}
export type DataWindowChange = 'reset' | 'append' | 'updateLast';

/** Bounded record storage. Views remain valid until the next mutation; drawing is caller-controlled. */
export class DataWindow<T> implements DataSource<T> {
  private rows: T[] = [];
  private snapshot: DataSnapshot<T> = { revision: 0, data: this.rows };
  private listeners = new Set<() => void>();
  private depth = 0;
  private pending: DataWindowChange | null = null;
  private rangeOnly = true;
  private from = Infinity;
  private to = 0;
  private disposed = false;
  lastChange: DataWindowChange = 'reset';
  constructor(
    readonly capacity: number,
    private readonly copyItem: (item: T) => T = (item) => item,
  ) {
    if (!Number.isSafeInteger(capacity) || capacity < 1)
      throw new Error('Data-window capacity must be a positive integer.');
  }
  getSnapshot = (): DataSnapshot<T> => this.snapshot;
  protected getCurrentData(): readonly T[] {
    return this.rows;
  }
  subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => {};
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  replace(data: readonly T[]): void {
    this.assertActive();
    this.rows = data.slice(-this.capacity).map(this.copyItem);
    this.changed('reset');
  }
  append(item: T): void {
    this.assertActive();
    const value = this.copyItem(item);
    const evicted = this.rows.length === this.capacity;
    if (evicted) this.rows = this.rows.slice(1);
    this.rows.push(value);
    this.changed(evicted ? 'reset' : 'append');
  }
  updateLast(item: T): void {
    this.assertActive();
    if (!this.rows.length) throw new Error('Cannot update an empty data window.');
    this.rows[this.rows.length - 1] = this.copyItem(item);
    this.changed('updateLast', this.rows.length - 1, this.rows.length);
  }
  updateRange(start: number, data: readonly T[]): void {
    this.assertActive();
    if (!Number.isInteger(start) || start < 0 || start + data.length > this.rows.length)
      throw new Error('Update range is outside retained data.');
    const next = data.map(this.copyItem);
    this.rows = this.rows.slice();
    for (let i = 0; i < next.length; i++) this.rows[start + i] = requiredAt(next, i);
    if (next.length) this.changed('reset', start, start + next.length);
  }
  batch(action: () => void): void {
    this.assertActive();
    if (!this.depth) this.rows = this.rows.slice();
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
    this.rows = [];
    this.changed('reset');
    this.publish();
    this.listeners.clear();
  }
  private assertActive(): void {
    if (this.disposed) throw new Error('Data window is disposed.');
  }
  private changed(kind: DataWindowChange, from?: number, to?: number): void {
    this.rangeOnly &&= from !== undefined && to !== undefined;
    if (from !== undefined && to !== undefined) {
      this.from = Math.min(this.from, from);
      this.to = Math.max(this.to, to);
    }
    this.pending = this.pending === null ? kind : 'reset';
    if (!this.depth) this.publish();
  }
  private publish(): void {
    if (this.pending === null) return;
    this.lastChange = this.pending;
    this.pending = null;
    this.snapshot = {
      revision: this.snapshot.revision + 1,
      data: this.rows,
      change: {
        previousRevision: this.snapshot.revision,
        kind: this.rangeOnly ? 'updateRange' : 'reset',
        from: this.rangeOnly ? this.from : 0,
        to: this.rangeOnly ? this.to : this.rows.length,
      },
    };
    this.rangeOnly = true;
    this.from = Infinity;
    this.to = 0;
    for (const listener of this.listeners) listener();
  }
}
