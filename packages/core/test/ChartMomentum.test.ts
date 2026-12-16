/** Checks that chart momentum starts momentum for a second flick made while the first one is still running. */

import { afterEach, expect, it, vi } from 'vitest';
import { ChartInteractionController, type InteractionState } from '@fae-suite/charts-core';

afterEach(() => vi.useRealTimers());

function setup(motionEnabled = true) {
  vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'Date'] });
  let offset = 0, scrollStart = 0;
  const timeScale = {
    barSpacing: () => 10, rightOffset: () => offset,
    startScroll: () => { scrollStart = offset; }, scrollTo: (x: number) => { offset = scrollStart - x / 10; }, endScroll: () => {},
    setRightOffset: (next: number) => { offset = next; }, zoom: vi.fn(), startScale: () => {}, scaleTo: () => {}, endScale: () => {},
    cancelAnimation: vi.fn(),
  };
  const priceScale = { pan: () => {}, startScale: () => {}, scaleTo: () => {}, endScale: () => {}, zoomAt: () => {} };
  const onPanStateChange = vi.fn();
  const controller = new ChartInteractionController({ timeScale, priceScale, requestRender: () => {},
    motionEnabled: () => motionEnabled, onPanStateChange });
  let state: InteractionState = { panScrollActive: false, panScrollX: 0, lastPanVelocity: 0, lastPanTs: 0, lastPanRightOffset: 0, kineticAnimation: null };
  const flick = () => {
    for (let i = 0; i < 6; i++) { state = controller.onPan(state, -40, 0); vi.advanceTimersByTime(8); }
    state = controller.onPanEnd(state, animation => { if (state.kineticAnimation === animation) state.kineticAnimation = null; });
  };
  return { controller, timeScale, flick, onPanStateChange, offset: () => offset,
    get state() { return state; }, set state(next) { state = next; } };
}

it('starts momentum for a second flick made while the first one is still running', () => {
  const chart = setup();
  chart.flick();
  vi.advanceTimersByTime(48);
  chart.flick();
  const second = chart.state.kineticAnimation;
  expect(second).not.toBeNull();
  vi.advanceTimersByTime(32);
  expect(chart.state.kineticAnimation).toBe(second);
  const released = chart.offset();
  vi.advanceTimersByTime(200);
  expect(chart.offset()).not.toBe(released);
  expect(chart.onPanStateChange.mock.calls).toEqual([[true]]);
  vi.advanceTimersByTime(10_000);
  expect(chart.onPanStateChange.mock.calls).toEqual([[true], [false]]);
  chart.controller.destroy();
});

it('stops a running flick when the user zooms', () => {
  const chart = setup();
  chart.flick();
  vi.advanceTimersByTime(48);
  chart.state = chart.controller.onZoom(chart.state, 100, 1.1);
  const zoomed = chart.offset();
  vi.advanceTimersByTime(500);
  expect(chart.offset()).toBe(zoomed);
  expect(chart.timeScale.cancelAnimation).toHaveBeenCalled();
  expect(chart.onPanStateChange.mock.calls).toEqual([[true], [false]]);
  chart.controller.destroy();
});

it('does not replay fallback momentum on repeated releases without a new drag', () => {
  const chart = setup();
  try {
    chart.state = chart.controller.onPan(chart.state, -10, 0);
    vi.advanceTimersByTime(10);
    chart.state = chart.controller.onPan(chart.state, -10, 0);
    vi.advanceTimersByTime(70);
    chart.state = chart.controller.onPanEnd(chart.state, () => {});
    expect(chart.onPanStateChange.mock.calls).toEqual([[true]]);
    vi.advanceTimersByTime(256);
    const released = chart.offset();
    expect(released).toBeGreaterThan(2);

    for (let click = 0; click < 5; click++) {
      chart.state = chart.controller.onPanEnd(chart.state, () => {});
      vi.advanceTimersByTime(256);
    }

    expect(chart.offset()).toBe(released);
    expect(chart.state.lastPanVelocity).toBe(0);
    expect(chart.state.kineticAnimation).toBeNull();
    expect(chart.onPanStateChange.mock.calls).toEqual([[true], [false]]);
  } finally {
    chart.controller.destroy();
  }
});

it('settles the pan on release when motion is disabled', () => {
  const chart = setup(false);
  chart.flick();
  expect(chart.onPanStateChange.mock.calls).toEqual([[true], [false]]);
  expect(chart.state.kineticAnimation).toBeNull();
  chart.controller.destroy();
});
