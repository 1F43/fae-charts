/** Checks that region loader releases loaded data if measuring its weight throws. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { RegionLoader, connectRegionLoader, numericRegions } from '@fae-suite/charts-core/loading';

const flush = () => vi.advanceTimersByTimeAsync(0);
function create(overrides: Partial<ConstructorParameters<typeof RegionLoader<number, number, number[]>>[0]> = {}) {
  return new RegionLoader<number, number, number[]>({
    regions: (page) => [{ key: String(page), region: page }],
    load: async ({ region }) => [region],
    sizeOf: (data) => data.length,
    maxSize: 4,
    maxRegions: 4,
    idleMs: 100,
    ...overrides,
  });
}

describe('region loading and retention', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('releases loaded data if measuring its weight throws', async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const loader = create({ sizeOf() { throw new Error('Invalid weight'); }, disposeData: release });
    loader.setViewport(2);
    await flush();
    expect(loader.getSnapshot().errors.get('2')).toEqual(new Error('Invalid weight'));
    expect(loader.getDataSnapshot().regions).toEqual([]);
    loader.dispose();
    expect(release).toHaveBeenCalledExactlyOnceWith([2]);
  });

  it('retries a timed out source that returns data after cancellation', async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const load = vi.fn().mockImplementationOnce((_request, signal: AbortSignal) =>
      new Promise(resolve => signal.addEventListener('abort', () => resolve([1]), { once: true })))
      .mockResolvedValueOnce([2]);
    const loader = create({ load, timeoutMs: 10, retryDelay: () => 5, disposeData: release });
    loader.setViewport(2);
    await vi.advanceTimersByTimeAsync(15);
    expect(load).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledExactlyOnceWith([1]);
    expect(loader.getDataSnapshot().regions[0]?.data).toEqual([2]);
    loader.dispose();
  });

  it('detaches a viewport that fails during initial synchronization', () => {
    const detach = vi.fn();
    const viewport = { subscribeViewport: () => detach, getViewport: () => { throw new Error('Unavailable'); } };
    expect(() => connectRegionLoader(viewport, { setViewport: vi.fn() })).toThrow('Unavailable');
    expect(detach).toHaveBeenCalledOnce();
  });

  it('dispatches visible regions first and promotes queued requests without cancelling in-flight work', async () => {
    vi.useFakeTimers();
    const completed: (() => void)[] = [];
    const load = vi.fn(
      ({ region }: { region: number }) => new Promise<number[]>((resolve) => completed.push(() => resolve([region]))),
    );
    const loader = create({
      concurrency: 1,
      load,
      regions: (page) => [
        { key: '1', region: 1, priority: -1 },
        { key: '2', region: 2, priority: page ? 1 : 0 },
        { key: '3', region: 3, priority: 2 },
      ],
    });
    loader.setViewport(0);
    await flush();
    expect(load.mock.calls[0][0].region).toBe(3);
    loader.setViewport(1);
    completed.shift()!();
    await flush();
    expect(load.mock.calls[1][0]).toMatchObject({ region: 2, priority: 1 });
    completed.shift()!();
    await flush();
    completed.shift()!();
    await flush();
    loader.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('deduplicates viewport events and retains successful empty coverage', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => [] as number[]);
    const loader = create({ load });
    loader.setViewport(1);
    loader.setViewport(1);
    await flush();
    loader.setViewport(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(loader.getSnapshot().regions).toHaveLength(1);
    loader.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('evicts unused pages on time, protects the viewport and reloads on return', async () => {
    vi.useFakeTimers();
    const disposeData = vi.fn();
    const load = vi.fn(async ({ region }: { region: number }) => [region]);
    const loader = create({ load, disposeData });
    loader.setViewport(1);
    await flush();
    loader.setViewport(2);
    await flush();
    await vi.advanceTimersByTimeAsync(101);
    expect(loader.getSnapshot().regions.map((page) => page.region)).toEqual([2]);
    expect(disposeData).toHaveBeenCalledWith([1]);
    loader.setViewport(1);
    await flush();
    expect(load).toHaveBeenCalledTimes(3);
    loader.dispose();
  });
  it('bounds retained points over 100 visited regions instead of accumulating them', async () => {
    vi.useFakeTimers();
    const loader = create();
    for (let index = 0; index < 100; index++) {
      loader.setViewport(index);
      await flush();
      expect(loader.getSnapshot().regions.length).toBeLessThanOrEqual(4);
    }
    expect(loader.getSnapshot().regions.map((page) => page.region)).toEqual([96, 97, 98, 99]);
    loader.dispose();
    expect(loader.getSnapshot().regions).toEqual([]);
  });
  it('drops obsolete results, bounds in-flight work, and clears stale demand', async () => {
    vi.useFakeTimers();
    let resolve!: (data: number[]) => void;
    const load = vi.fn(
      () =>
        new Promise<number[]>((done) => {
          resolve = done;
        }),
    );
    const loader = create({ load, concurrency: 1 });
    loader.setViewport(1);
    await flush();
    for (let index = 2; index <= 100; index++) loader.setViewport(index);
    expect(load).toHaveBeenCalledTimes(1);
    resolve([1]);
    await flush();
    expect(load).toHaveBeenCalledTimes(2);
    expect(load.mock.calls[1][0].region).toBe(100);
    expect(loader.getSnapshot().regions).toEqual([]);
    loader.dispose();
    resolve([100]);
    await flush();
    expect(loader.getSnapshot().regions).toEqual([]);
  });
  it('invalidates same-key results across dataset reset', async () => {
    vi.useFakeTimers();
    let resolve!: (data: number[]) => void;
    const loader = create({
      load: () =>
        new Promise((done) => {
          resolve = done;
        }),
      concurrency: 1,
    });
    loader.setViewport(1);
    await flush();
    loader.reset();
    loader.setViewport(1);
    resolve([10]);
    await flush();
    expect(loader.getSnapshot().regions).toEqual([]);
    resolve([20]);
    await flush();
    expect(loader.getSnapshot().regions[0].data).toEqual([20]);
    loader.dispose();
  });
  it('reports failure and oversized responses without an automatic retry loop', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue([1]);
    const loader = create({ load });
    loader.setViewport(1);
    await flush();
    loader.setViewport(1);
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(loader.getSnapshot().errors.size).toBe(1);
    loader.retry();
    await flush();
    expect(loader.getSnapshot().errors.size).toBe(0);
    loader.dispose();
    const oversized = create({ load: async () => [1, 2, 3, 4, 5] });
    oversized.setViewport(1);
    await flush();
    expect(oversized.getSnapshot().regions).toEqual([]);
    expect(oversized.getSnapshot().errors.size).toBe(1);
    oversized.dispose();
  });
  it('publishes timeout while an uncooperative source still occupies its concurrency slot', async () => {
    vi.useFakeTimers();
    const loader = create({ timeoutMs: 20, load: () => new Promise(() => undefined) });
    loader.setViewport(1);
    await vi.advanceTimersByTimeAsync(21);
    expect(loader.getSnapshot().errors.get('1')).toBeInstanceOf(Error);
    loader.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('connects arbitrary viewport sources and detaches independently of data ownership', () => {
    const detach = vi.fn();
    const setViewport = vi.fn();
    const disconnect = connectRegionLoader(
      { getViewport: () => ({ category: 'A' }), subscribeViewport: () => detach },
      { setViewport },
    );
    expect(setViewport).toHaveBeenCalledWith({ category: 'A' });
    disconnect();
    expect(detach).toHaveBeenCalledOnce();
  });
  it('tiles 1D/2D/3D domains, clips bounds, and refuses unbounded demand', () => {
    expect(
      numericRegions([{ min: 90, max: 110 }], { tileSize: [100], prefetch: 0, bounds: [{ min: 0, max: 100 }] }),
    ).toEqual([{ key: '[{"min":0,"max":100}]', region: [{ min: 0, max: 100 }] }]);
    for (const dimensions of [2, 3]) {
      const region = Array.from({ length: dimensions }, () => ({ min: 0, max: 20 }));
      expect(numericRegions(region, { tileSize: Array(dimensions).fill(10), prefetch: 0 })).toHaveLength(
        2 ** dimensions,
      );
    }
    expect(() => numericRegions([{ min: 0, max: 1e9 }], { tileSize: [1] })).toThrow('Too many tiles');
  });
  it('surfaces excessive viewport demand and recovers on a smaller viewport', async () => {
    vi.useFakeTimers();
    const loader = create({
      regions: (count) => Array.from({ length: count }, (_, region) => ({ key: String(region), region })),
    });
    loader.setViewport(10);
    expect(loader.getSnapshot().error).toBeInstanceOf(Error);
    expect(loader.getSnapshot().loading).toEqual([]);
    loader.setViewport(1);
    await flush();
    expect(loader.getSnapshot().error).toBeNull();
    expect(loader.getSnapshot().regions).toHaveLength(1);
    loader.dispose();
  });
});
