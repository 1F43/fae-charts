/** Checks that chart motion draws immediately without motion and completes an interrupted transition exactly once. */

import { afterEach, expect, it, vi } from 'vitest';
import { ChartMotion, markProgress } from '../src/interaction/ChartMotion.js';

afterEach(() => vi.restoreAllMocks());

it('draws immediately without motion and completes an interrupted transition exactly once', () => {
  const schedule = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(2);
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const chart = new ChartMotion(document.createElement('canvas'));
  const draw = vi.fn();
  chart.play(0, draw);
  expect(schedule).not.toHaveBeenCalled();
  chart.play(200, draw);
  schedule.mock.calls[0]![0](1000);
  schedule.mock.calls[1]![0](1100);
  chart.finish();
  chart.finish();
  expect(draw.mock.calls.flat()).toEqual([1, 0, .75, 1]);
  expect(cancel).toHaveBeenCalledWith(2);
});

it('skips motion on fast updates and releases the pending frame', () => {
  vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(4);
  const cancel = vi.spyOn(window, 'cancelAnimationFrame');
  const chart = new ChartMotion(document.createElement('canvas'));
  const draw = vi.fn();
  chart.play(200, draw);
  chart.play(200, draw);
  expect(draw.mock.calls.flat()).toEqual([0, 1]);
  expect(cancel).toHaveBeenCalledWith(4);
});

it('stages marks in data order and keeps shared endpoints exact', () => {
  expect(markProgress(.5, 0, 3)).toBeGreaterThan(markProgress(.5, 2, 3));
  expect(markProgress(1, 2, 3)).toBe(1);
  expect(markProgress(0, 0, 1)).toBe(0);
});
