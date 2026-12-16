/** Checks that time scale future limit lets an offset observer cancel an animation from its current frame. */

import { expect, it, vi } from 'vitest';
import { TimeScale } from '@fae-suite/charts-core';

function setup(width = 600, barSpacing = 10, barCount = 200) {
  const scale = new TimeScale({ barSpacing });
  scale.setWidth(width);
  scale.update({ baseIndex: barCount - 1, barCount });
  return scale;
}

function expectLatestVisible(scale: TimeScale) {
  const x = scale.indexToCoordinate(scale.baseIndex());
  expect(x).toBeGreaterThanOrEqual(0);
  expect(x).toBeLessThan(scale.width());
  expect(scale.visibleStrictRange()!.left()).toBeLessThanOrEqual(scale.baseIndex());
}

it('cancels navigation in the original window and jumps to latest when the new window requests reduced motion', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const child = frame.contentWindow!;
    const schedule = vi.fn(() => 23);
    const cancel = vi.fn();
    Object.assign(child, { matchMedia: () => ({ matches: false }), requestAnimationFrame: schedule, cancelAnimationFrame: cancel });
    let view = child;
    const scale = new TimeScale({ rightOffset: 2 }, () => view);
    scale.setWidth(600);
    scale.update({ baseIndex: 199, barCount: 200 });
    scale.setRightOffset(-30);
    scale.scrollToLatest();
    expect(schedule).toHaveBeenCalledOnce();
    expect(scale.rightOffset()).toBe(-30);
    view = window;
    const previous = Object.getOwnPropertyDescriptor(view, 'matchMedia');
    try {
      Object.defineProperty(view, 'matchMedia', { configurable: true, value: () => ({ matches: true }) });
      scale.scrollToLatest();
      expect(cancel).toHaveBeenCalledWith(23);
      expect(scale.rightOffset()).toBe(2);
    } finally {
      if (previous) Object.defineProperty(view, 'matchMedia', previous);
      else Reflect.deleteProperty(view, 'matchMedia');
    }
  } finally {
    frame.remove();
  }
});

it('lets an offset observer cancel an animation from its current frame', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const view = frame.contentWindow!;
    const frames = new Map<number, FrameRequestCallback>();
    let nextId = 0;
    view.requestAnimationFrame = callback => {
      frames.set(++nextId, callback);
      return nextId;
    };
    view.cancelAnimationFrame = id => { frames.delete(id); };
    const scale = new TimeScale({}, () => view);
    scale.setWidth(600);
    scale.update({ baseIndex: 199, barCount: 200 });
    scale.setRightOffset(-30);
    scale.onRightOffsetChanged = () => scale.cancelAnimation();
    scale.scrollToLatest();
    const callback = frames.get(1)!;
    frames.delete(1);
    callback(view.performance.now() + 16);
    expect(scale.rightOffset()).toBeGreaterThan(-30);
    expect(frames.size).toBe(0);
  } finally {
    frame.remove();
  }
});

it.each([
  [600, 10, 200], [600, 0.5, 200], [300, 250, 200], [100, 1000, 200],
  [600, 10, 1], [1, 10, 200],
])('keeps the latest candle visible at the future limit (%d px, %d spacing, %d bars)', (width, spacing, count) => {
  const scale = setup(width, spacing, count);
  scale.setRightOffset(100_000);
  expectLatestVisible(scale);
});

it('clamps direct dragging and subsequent momentum offsets at the same future boundary', () => {
  const scale = setup();
  scale.startScroll(0);
  scale.scrollTo(-100_000);
  scale.endScroll();
  expectLatestVisible(scale);
  const limit = scale.rightOffset();
  for (let frame = 1; frame <= 10; frame++) {
    scale.setRightOffset(limit + frame * 10);
    expect(scale.rightOffset()).toBe(limit);
    expectLatestVisible(scale);
  }
});

it('keeps the latest candle visible when resizing and zooming at the future boundary', () => {
  const scale = setup();
  scale.setRightOffset(100_000);
  scale.setWidth(200);
  expectLatestVisible(scale);
  scale.zoom(100, 20);
  expectLatestVisible(scale);
  scale.setBarSpacing(1000);
  expectLatestVisible(scale);
});

it('preserves initial padding before data and layout are ready', () => {
  const scale = new TimeScale({ rightOffset: 8 });
  scale.update({ baseIndex: 199, barCount: 200 });
  expect(scale.rightOffset()).toBe(8);
  scale.setWidth(600);
  expect(scale.rightOffset()).toBe(8);
});

it('allows scrolling into history without forcing the latest candle on screen', () => {
  const scale = setup();
  scale.setRightOffset(-100);
  expect(scale.rightOffset()).toBe(-100);
  expect(scale.indexToCoordinate(scale.baseIndex())).toBeGreaterThan(scale.width());
});

it('allows navigation beyond a historical window and restores the future limit at the live edge', () => {
  const scale = setup();
  scale.setRightEdgeIsLatest(false);
  scale.setRightOffset(300);
  expect(scale.rightOffset()).toBe(300);
  scale.startScroll(0);
  scale.scrollTo(-1000);
  scale.endScroll();
  expect(scale.rightOffset()).toBe(400);
  scale.setWidth(300);
  scale.setBarSpacing(20);
  expect(scale.rightOffset()).toBeGreaterThan(300);
  scale.setRightEdgeIsLatest(true);
  expectLatestVisible(scale);
});

it.each([
  { maxRightOffset: 5, fixRightEdge: false },
  { maxRightOffset: undefined, fixRightEdge: true },
])('keeps explicit limits for historical windows: %j', options => {
  const scale = new TimeScale({ barSpacing: 10, ...options });
  scale.setWidth(600);
  scale.update({ baseIndex: 199, barCount: 200 });
  scale.setRightEdgeIsLatest(false);
  scale.setRightOffset(300);
  expect(scale.rightOffset()).toBe(options.fixRightEdge ? 0 : 5);
});
