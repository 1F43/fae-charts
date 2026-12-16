/** Checks that region loader retry recovers a demanded page without viewport input and caps retry attempts. */

import { afterEach, expect, it, vi } from 'vitest';
import { RegionLoader } from '@fae-suite/charts-core';
let loader: RegionLoader<number, number, number[]>;
afterEach(() => { loader?.dispose(); vi.useRealTimers(); });
it('recovers a demanded page without viewport input and caps retry attempts', async () => {
  vi.useFakeTimers();
  const load = vi.fn(async () => { throw new Error('Unavailable'); });
  loader = new RegionLoader({ regions: page => [{ key: String(page), region: page }], load, sizeOf: rows => rows.length,
    maxSize: 5, retryDelay: (_error, attempt) => attempt <= 2 ? 100 : null });
  loader.setViewport(1); await vi.advanceTimersByTimeAsync(1000);
  expect(load).toHaveBeenCalledTimes(3); expect(loader.getSnapshot().errors.size).toBe(1);
  await vi.advanceTimersByTimeAsync(60000); expect(load).toHaveBeenCalledTimes(3);
  loader.dispose(); expect(vi.getTimerCount()).toBe(0);
});
it('manual retry honors an active cooldown and obsolete demand cancels the scheduled retry', async () => {
  vi.useFakeTimers();
  const load = vi.fn(async ({ region }: { region: number }) => { if (region === 1) throw new Error('429'); return [region]; });
  loader = new RegionLoader({ regions: page => [{ key: String(page), region: page }], load, sizeOf: rows => rows.length,
    maxSize: 5, retryDelay: () => 1000 });
  loader.setViewport(1); await vi.advanceTimersByTimeAsync(0);
  loader.retry(); await vi.advanceTimersByTimeAsync(999); expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1); expect(load).toHaveBeenCalledTimes(2);
  loader.setViewport(2); await vi.advanceTimersByTimeAsync(5000);
  expect(load).toHaveBeenCalledTimes(3); expect(loader.getSnapshot().errors.size).toBe(0);
  expect(loader.getSnapshot().regions[0].data).toEqual([2]);
});
