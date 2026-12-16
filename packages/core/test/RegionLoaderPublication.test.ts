/** Checks that region loader publication keeps data snapshots stable through another page failure, cooldown and retry status. */

import { afterEach, expect, it, vi } from 'vitest';
import { RegionLoader } from '@fae-suite/charts-core';
let loader: RegionLoader<number, number, number[]>;
afterEach(() => { loader?.dispose(); vi.useRealTimers(); });

it('keeps data snapshots stable through another page failure, cooldown and retry status', async () => {
  vi.useFakeTimers();
  loader = new RegionLoader({ regions: () => [{ key: 'ok', region: 0 }, { key: 'failure', region: 1 }],
    load: async ({ region }) => { if (region) throw new Error('429'); return [10]; },
    sizeOf: rows => rows.length, maxSize: 2, retryDelay: (_, attempt) => attempt < 2 ? 100 : null });
  const data = vi.fn(), status = vi.fn();
  loader.subscribeData(data); loader.subscribe(status);
  const empty = loader.getDataSnapshot();
  loader.setViewport(0);
  expect(loader.getDataSnapshot()).toBe(empty);
  await vi.advanceTimersByTimeAsync(0);
  expect(data).toHaveBeenCalledTimes(1);
  const loaded = loader.getDataSnapshot();
  loader.retry();
  await vi.advanceTimersByTimeAsync(100);
  expect(loader.getDataSnapshot()).toBe(loaded);
  expect(loader.getSnapshot().regions).toBe(loaded.regions);
  expect(data).toHaveBeenCalledTimes(1);
  expect(status.mock.calls.length).toBeGreaterThan(1);
  loader.reset();
  expect(data).toHaveBeenCalledTimes(2);
  expect(loader.getDataSnapshot().dataRevision).toBe(2);
});

it('publishes eviction and releases data/listeners/timers on disposal', async () => {
  vi.useFakeTimers();
  loader = new RegionLoader({ regions: n => [{ key: String(n), region: n }], load: async ({ region }) => [region],
    sizeOf: rows => rows.length, maxSize: 1, maxRegions: 1 });
  const data = vi.fn(); loader.subscribeData(data);
  for (let n = 0; n < 20; n++) { loader.setViewport(n); await vi.advanceTimersByTimeAsync(0); }
  expect(loader.getDataSnapshot().regions.map(region => region.data)).toEqual([[19]]);
  loader.dispose();
  expect(loader.getDataSnapshot().regions).toEqual([]);
  expect(vi.getTimerCount()).toBe(0);
  const count = data.mock.calls.length;
  loader.setViewport(30); expect(data).toHaveBeenCalledTimes(count);
});
