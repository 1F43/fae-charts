/** Defines region loader fields for region, size, and data revision. */

import { RegionCache } from './RegionCache.js';

/** A source-defined, completely loadable tile/page. Keys include dataset and resolution. */
export interface RegionRequest<R> {
  key: string;
  region: R;
  /** Higher values dispatch first. */ priority?: number;
}
export interface LoadedRegion<R, T> extends RegionRequest<R> {
  data: T;
  size: number;
}
export interface RegionLoaderDataSnapshot<R, T> {
  /** Changes only when a retained region is committed, replaced or evicted. */
  dataRevision: number;
  regions: readonly LoadedRegion<R, T>[];
}
export interface RegionLoaderSnapshot<R, T> extends RegionLoaderDataSnapshot<R, T> {
  revision: number;
  loading: readonly string[];
  errors: ReadonlyMap<string, unknown>;
  /** Invalid viewport demand (e.g. too many tiles), separate from per-region failures. */
  error: unknown;
}
export interface RegionLoaderOptions<V, R, T> {
  /** Visible regions first, then optional neighboring regions for prefetch. Must be bounded. */
  regions: (viewport: V) => readonly RegionRequest<R>[];
  /** Resolve a complete region, including a successful empty region. Handle server paging here. */
  load: (request: RegionRequest<R>, signal: AbortSignal) => Promise<T>;
  /** Retained weight, e.g. rows, points or bytes. */
  sizeOf: (data: T) => number;
  maxSize: number;
  maxRegions?: number;
  concurrency?: number;
  idleMs?: number;
  timeoutMs?: number;
  /** Optional bounded recovery policy. Attempt is one-based; null leaves explicit retry. */
  retryDelay?: (error: unknown, attempt: number) => number | null;
  /** Release external resources; ordinary arrays need no callback. */
  disposeData?: (data: T) => void;
}

/** Framework/server/coordinate independent loading with a bounded, reloadable region cache. */
export class RegionLoader<V, R, T> {
  private readonly cache: RegionCache<R, T>;
  private wanted = new Map<string, RegionRequest<R>>();
  private readonly active = new Map<string, { abort: AbortController; timer: ReturnType<typeof setTimeout> }>();
  private readonly errors = new Map<string, unknown>();
  private readonly listeners = new Set<() => void>();
  private readonly dataListeners = new Set<() => void>();
  private cacheRevision = 0;
  private dataSnapshot: RegionLoaderDataSnapshot<R, T> = { dataRevision: 0, regions: [] };
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly retries = new Map<string, { attempt: number; at: number }>();
  private disposed = false;
  private snapshot: RegionLoaderSnapshot<R, T> = {
    ...this.dataSnapshot,
    revision: 0,
    loading: [],
    errors: new Map(),
    error: null,
  };
  private viewportError: unknown = null;
  private readonly maxRegions: number;
  private readonly concurrency: number;
  private readonly idleMs: number;
  private readonly timeoutMs: number;

  constructor(private readonly options: RegionLoaderOptions<V, R, T>) {
    this.maxRegions = options.maxRegions ?? 16;
    this.concurrency = options.concurrency ?? 2;
    this.idleMs = options.idleMs ?? 10 * 60_000;
    this.timeoutMs = options.timeoutMs ?? 30_000;
    for (const value of [options.maxSize, this.maxRegions, this.concurrency, this.idleMs, this.timeoutMs]) {
      if (!Number.isFinite(value) || value <= 0) throw new Error('Region loader limits must be finite and positive.');
    }
    if (!Number.isInteger(this.maxRegions) || !Number.isInteger(this.concurrency))
      throw new Error('Region counts must be integers.');
    this.cache = new RegionCache(options.maxSize, this.maxRegions, this.idleMs, data => options.disposeData?.(data), () => this.publish());
  }

  getSnapshot = (): RegionLoaderSnapshot<R, T> => this.snapshot;
  /** Stable across loading/error/retry-only publications; safe for external-store selectors. */
  getDataSnapshot = (): RegionLoaderDataSnapshot<R, T> => this.dataSnapshot;
  subscribeData = (listener: () => void): (() => void) => {
    if (this.disposed) return () => undefined;
    this.dataListeners.add(listener);
    return () => {
      this.dataListeners.delete(listener);
    };
  };
  subscribe = (listener: () => void): (() => void) => {
    if (this.disposed) return () => undefined;
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setViewport(viewport: V): void {
    if (this.disposed) return;
    let next: Map<string, RegionRequest<R>>;
    try {
      const requests = this.options.regions(viewport);
      next = new Map(requests.map((request) => [request.key, request]));
      if (next.size > this.maxRegions) throw new Error('Viewport exceeds maxRegions; request coarser or larger tiles.');
    } catch (error) {
      this.viewportError = error;
      this.publish();
      return;
    }
    const recovered = this.viewportError !== null;
    this.viewportError = null;
    if (
      next.size === this.wanted.size &&
      [...next].every(([key, value]) => this.wanted.has(key) && this.wanted.get(key)?.priority === value.priority)
    ) {
      if (recovered) this.publish();
      return;
    }
    this.cache.setWanted(next);
    this.wanted = next;
    for (const [key, request] of this.active) {
      if (!next.has(key)) {
        clearTimeout(request.timer);
        request.abort.abort();
      }
    }
    for (const key of this.errors.keys()) if (!next.has(key)) this.errors.delete(key);
    for (const key of this.retries.keys()) if (!next.has(key)) this.retries.delete(key);
    this.pump();
    this.publish();
    this.scheduleRetry();
  }

  /** Explicit retries prevent failed/empty responses from causing viewport request loops. */
  retry(): void {
    if (this.disposed) return;
    this.errors.clear();
    for (const retry of this.retries.values()) {
      if (!Number.isFinite(retry.at)) retry.at = Date.now();
      retry.attempt = 0;
    }
    this.pump();
    this.publish();
    this.scheduleRetry();
  }

  /** Dataset changes invalidate both cached pages and responses still in flight. */
  reset(): void {
    this.viewportError = null;
    this.wanted.clear();
    for (const request of this.active.values()) {
      clearTimeout(request.timer);
      request.abort.abort();
    }
    this.cache.clear();
    this.errors.clear();
    this.retries.clear();
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.publish();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.reset();
    this.listeners.clear();
    this.dataListeners.clear();
  }

  private pump(): void {
    if (this.disposed) return;
    for (const [key, request] of [...this.wanted].sort((a, b) => (b[1].priority ?? 0) - (a[1].priority ?? 0))) {
      if (this.active.size >= this.concurrency) break;
      if (this.cache.has(key) || this.active.has(key) || this.errors.has(key)) continue;
      if ((this.retries.get(key)?.at ?? 0) > Date.now()) continue;
      void this.loadRegion(request);
    }
  }

  private async loadRegion(request: RegionRequest<R>): Promise<void> {
    const { key } = request;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      const error = new Error('Region request timed out.');
      abort.abort(error);
      this.recordFailure(key, error);
      this.publish();
    }, this.timeoutMs);
    this.active.set(key, { abort, timer });
    try {
      await Promise.resolve();
      if (abort.signal.aborted) return;
      const dispatched = this.wanted.get(key) ?? request;
      const data = await this.options.load(dispatched, abort.signal);
      if (abort.signal.aborted) {
        this.options.disposeData?.(data);
        return;
      }
      try {
        this.cache.insert(dispatched, data, this.options.sizeOf(data));
      } catch (error) {
        this.options.disposeData?.(data);
        throw error;
      }
      this.retries.delete(key);
    } catch (error) {
      if (!abort.signal.aborted) this.recordFailure(key, error);
    } finally {
      clearTimeout(timer);
      this.active.delete(key);
      this.pump();
      this.publish();
      this.scheduleRetry();
    }
  }

  private recordFailure(key: string, error: unknown): void {
    this.errors.set(key, error);
    const attempt = (this.retries.get(key)?.attempt ?? 0) + 1;
    let delay: number | null | undefined;
    try {
      delay = this.options.retryDelay?.(error, attempt);
    } catch (policyError) {
      this.errors.set(key, policyError);
    }
    this.retries.set(key, {
      attempt,
      at: delay != null && Number.isFinite(delay) && delay >= 0 ? Date.now() + Math.max(1, delay) : Infinity,
    });
  }

  private scheduleRetry(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    if (this.disposed || this.active.size >= this.concurrency) return;
    let at = Infinity;
    for (const [key, retry] of this.retries)
      if (this.wanted.has(key) && !this.cache.has(key) && !this.active.has(key)) at = Math.min(at, retry.at);
    if (!Number.isFinite(at)) return;
    this.retryTimer = setTimeout(
      () => {
        this.retryTimer = undefined;
        for (const [key, retry] of this.retries) if (retry.at <= Date.now()) this.errors.delete(key);
        this.pump();
        this.publish();
        this.scheduleRetry();
      },
      Math.max(1, Math.min(2_147_483_647, at - Date.now())),
    );
  }

  private publish(): void {
    const dataChanged = this.cacheRevision !== this.cache.revision;
    if (dataChanged) {
      this.cacheRevision = this.cache.revision;
      this.dataSnapshot = {
        dataRevision: this.dataSnapshot.dataRevision + 1,
        regions: this.cache.snapshot(),
      };
    }
    this.snapshot = {
      ...this.dataSnapshot,
      revision: this.snapshot.revision + 1,
      loading: [...this.active.keys()],
      errors: new Map(this.errors),
      error: this.viewportError,
    };
    if (dataChanged) for (const listener of this.dataListeners) listener();
    for (const listener of this.listeners) listener();
  }
}

/** Connect any chart, category navigator or camera adapter. Unbinding does not dispose shared data. */
export function connectRegionLoader<V>(
  viewport: { getViewport(): V | null; subscribeViewport(listener: () => void): () => void },
  loader: { setViewport(viewport: V): void },
): () => void {
  const update = () => {
    const region = viewport.getViewport();
    if (region !== null) loader.setViewport(region);
  };
  const detach = viewport.subscribeViewport(update);
  try {
    update();
    return detach;
  } catch (error) {
    detach();
    throw error;
  }
}
