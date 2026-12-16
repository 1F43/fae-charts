/** Checks that interaction tools keeps reversed range handles and the overview in screen order. */

import { HoverMotion } from '../src/interaction/HoverMotion';
import { placeChartTooltip } from '../src/tooltip/placement';
import type { RenderContext } from '../src/rendering/RenderContext';
import { describe, expect, it, vi } from 'vitest';
import { containsLassoPoint, createChartRange } from '../src/interaction/interactionTools';

describe('shared chart tools', () => {
  it('keeps reversed range handles and the overview in screen order', () => {
    const overview = [1, 2, 3];
    let visible = { min: 10, max: 40 };
    const range = createChartRange({ read: () => ({ visible, domain: { min: 0, max: 100 }, reversed: true, overview }),
      write: next => { visible = next; }, subscribe: () => () => {} });
    expect(range.read()).toMatchObject({ start: 60, end: 90, overview: [3, 2, 1] });
    range.write(20, 75);
    expect(visible).toEqual({ min: 25, max: 80 });
    expect(overview).toEqual([1, 2, 3]);
  });

  it('places a wide tooltip on the opposite side of a narrow plot without crossing an axis', () => {
    const plot = { left: 40, right: 290, top: 20, bottom: 280 };
    expect(placeChartTooltip(160, 55, 180, 100, plot, 8)).toEqual([110, 180]);
    expect(placeChartTooltip(170, 255, 180, 100, plot, 8)).toEqual([40, 20]);
  });

  it('bounds hover work to two marks, stops when settled and skips motion at zero duration', () => {
    const motion = new HoverMotion<number>();
    const context = { setOpacity: vi.fn() } as unknown as RenderContext;
    const paint = vi.fn();
    const clock = vi.spyOn(performance, 'now');
    try {
      for (let i = 0; i < 6; i++) {
        clock.mockReturnValue(100 + i * 16);
        paint.mockClear();
        expect(motion.draw(context, i, i, 120, paint)).toBe(true);
        expect(paint.mock.calls.length).toBeLessThanOrEqual(2);
      }
      clock.mockReturnValue(400);
      expect(motion.draw(context, 5, 5, 120, paint)).toBe(false);
      paint.mockClear();
      expect(motion.draw(context, 6, 6, 0, paint)).toBe(false);
      expect(paint).toHaveBeenCalledExactlyOnceWith(6);
      motion.reset();
      expect(motion.draw(context, null, null, 120, paint)).toBe(false);
    } finally { clock.mockRestore(); }
  });

  it('excludes points in the open notch of a concave lasso', () => {
    const polygon = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }, { x: 4, y: 4 }, { x: 0, y: 8 }];
    expect(containsLassoPoint(polygon, 2, 2)).toBe(true);
    expect(containsLassoPoint(polygon, 4, 7)).toBe(false);
    expect(containsLassoPoint(polygon, 9, 4)).toBe(false);
  });

  it('maps range percentages to a logarithmic scale and rejects empty windows', () => {
    const domain = { min: 1, max: 10000 };
    let visible = { min: 10, max: 1000 };
    const range = createChartRange({ read: () => ({ domain, visible, logarithmic: true, overview: [] }),
      write: next => { visible = next; }, subscribe: () => () => {} });
    expect(range.read()).toMatchObject({ start: 25 });
    expect(range.read()?.end).toBeCloseTo(75);
    range.write(25, 50);
    expect(visible.min).toBeCloseTo(10);
    expect(visible.max).toBeCloseTo(100);
    range.write(60, 60);
    expect(visible.max).toBeCloseTo(100);
  });
});
