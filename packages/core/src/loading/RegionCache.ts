/** Stores loaded regions so chart navigation can reuse data already fetched. */

import type { LoadedRegion, RegionRequest } from './RegionLoader.js';

type Entry<R, T> = { region: LoadedRegion<R, T>; unusedSince: number | null };

export class RegionCache<R, T> {
  private readonly entries = new Map<string, Entry<R, T>>();
  private weight = 0;
  private timer?: ReturnType<typeof setTimeout>;
  revision = 0;

  constructor(
    private readonly maxSize: number,
    private readonly maxRegions: number,
    private readonly idleMs: number,
    private readonly release: (data: T) => void,
    private readonly notify: () => void,
  ) {}

  has(key: string): boolean {
    return this.entries.has(key);
  }

  snapshot(): LoadedRegion<R, T>[] {
    return Array.from(this.entries.values(), entry => ({ ...entry.region }));
  }

  setWanted(wanted: ReadonlyMap<string, RegionRequest<R>>): void {
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      entry.unusedSince = wanted.has(key) ? null : entry.unusedSince ?? now;
    }
    this.prune();
  }

  insert(request: RegionRequest<R>, data: T, size: number): void {
    if (!Number.isFinite(size) || size < 0 || size > this.maxSize) {
      throw new Error('Region exceeds maxSize or has invalid size.');
    }
    this.prune(size, 1);
    if (this.weight + size > this.maxSize) {
      throw new Error('Visible regions exceed maxSize; request a lower resolution or increase the budget.');
    }
    this.entries.set(request.key, { region: { ...request, data, size }, unusedSince: null });
    this.weight += size;
    this.revision++;
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    for (const entry of this.entries.values()) this.remove(entry);
  }

  private remove(entry: Entry<R, T>): void {
    this.entries.delete(entry.region.key);
    this.weight = this.entries.size ? this.weight - entry.region.size : 0;
    this.revision++;
    this.release(entry.region.data);
  }

  private prune(extraSize = 0, extraCount = 0): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const now = Date.now();
    const unused = Array.from(this.entries.values())
      .filter((entry): entry is Entry<R, T> & { unusedSince: number } => entry.unusedSince !== null)
      .sort((a, b) => a.unusedSince - b.unusedSince);
    for (const entry of unused) {
      const remaining = this.idleMs - (now - entry.unusedSince);
      if (remaining > 0 && this.weight + extraSize <= this.maxSize && this.entries.size + extraCount <= this.maxRegions) {
        this.timer = setTimeout(() => {
          this.prune();
          this.notify();
        }, Math.min(2_147_483_647, remaining));
        break;
      }
      this.remove(entry);
    }
  }
}
