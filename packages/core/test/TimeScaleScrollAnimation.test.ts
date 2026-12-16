/** Checks that time scale scroll animation finishes a scroll when motion is disabled on a parent during playback. */

import { expect, it, vi } from 'vitest';
import { TimeScaleScrollAnimation } from '../src/scales/TimeScaleScrollAnimation.js';

it('finishes a scroll when motion is disabled on a parent during playback', () => {
  const parent = document.createElement('div');
  const host = parent.appendChild(document.createElement('div'));
  const schedule = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
  const update = vi.fn();
  try {
    const scroll = new TimeScaleScrollAnimation();
    scroll.start(window, 0, 80, 400, update, host);
    parent.setAttribute('animation-enabled', 'false');
    schedule.mock.calls[0]![0](performance.now());
    expect(update).toHaveBeenCalledWith(80);
    expect(schedule).toHaveBeenCalledTimes(1);
    scroll.start(window, 80, 42, 400, update, host);
    expect(update).toHaveBeenLastCalledWith(42);
    expect(schedule).toHaveBeenCalledTimes(1);
  } finally {
    schedule.mockRestore();
  }
});
