/** Checks that mouse handler updates surface hover before a host stops propagation and suppresses crosshair for consumed moves. */

import { describe, expect, it, vi } from 'vitest';
import { MouseHandler } from '@fae-suite/charts-core';

function setup() {
  const parent = document.createElement('div'), canvas = document.createElement('canvas');
  parent.append(canvas); document.body.append(parent);
  const callbacks = { onPan: vi.fn(), onPanEnd: vi.fn(), onZoom: vi.fn(), onMouseMove: vi.fn(),
    onCrosshairMove: vi.fn(), onWheel: vi.fn() };
  const handler = new MouseHandler(canvas, callbacks);
  return { parent, canvas, callbacks, dispose: () => { handler.destroy(); parent.remove(); } };
}

describe('canvas control pointer capture', () => {
  it('updates surface hover before a host stops propagation and suppresses crosshair for consumed moves', () => {
    const { parent, canvas, callbacks, dispose } = setup();
    parent.addEventListener('mousemove', event => event.stopPropagation());
    callbacks.onMouseMove.mockReturnValue(true);
    canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 20, clientY: 30 }));
    expect(callbacks.onMouseMove).toHaveBeenCalledOnce();
    expect(callbacks.onCrosshairMove).not.toHaveBeenCalled();
    callbacks.onMouseMove.mockReturnValue(false);
    canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(callbacks.onMouseMove).toHaveBeenCalledTimes(2);
    expect(callbacks.onCrosshairMove).toHaveBeenCalledOnce();
    dispose();
  });
  it('does not duplicate canvas moves at window and still pans across the canvas edge', () => {
    const { canvas, callbacks, dispose } = setup();
    canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, buttons: 1 }));
    canvas.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 10 }));
    expect(callbacks.onMouseMove).toHaveBeenCalledOnce(); expect(callbacks.onPan).toHaveBeenCalledOnce();
    window.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, clientX: 20 }));
    expect(callbacks.onPan).toHaveBeenCalledTimes(2);
    dispose();
  });
  it('lets a surface menu consume wheel input without zooming the chart and releases listeners', () => {
    const { canvas, callbacks, dispose } = setup();
    callbacks.onWheel.mockReturnValue(true);
    const event = new WheelEvent('wheel', { deltaY: 30, cancelable: true });
    canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true); expect(callbacks.onZoom).not.toHaveBeenCalled();
    dispose();
    canvas.dispatchEvent(new MouseEvent('mousemove'));
    window.dispatchEvent(new MouseEvent('mousemove'));
    expect(callbacks.onMouseMove).not.toHaveBeenCalled();
  });
  it('does not pan from a single touch when panning is disabled but pinch zoom is allowed', () => {
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    const callbacks = { onPan: vi.fn(), onPanEnd: vi.fn(), onZoom: vi.fn() };
    const handler = new MouseHandler(canvas, callbacks, { allowPan: false, allowPinchZoom: true });
    const touch = (type: string, clientX: number) => {
      const event = new Event(type, { cancelable: true });
      Object.defineProperty(event, 'touches', { value: [{ clientX, clientY: 0 }] });
      canvas.dispatchEvent(event);
    };
    touch('touchstart', 10);
    touch('touchmove', 40);
    canvas.dispatchEvent(new Event('touchend'));
    expect(callbacks.onPan).not.toHaveBeenCalled();
    expect(callbacks.onPanEnd).not.toHaveBeenCalled();
    handler.destroy();
    canvas.remove();
  });
});

it('anchors pinches locally and leaves disabled touch gestures to the browser', () => {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 20, 400, 180));
  const onZoom = vi.fn();
  const handler = new MouseHandler(canvas, { onZoom, onPan: vi.fn(), onPanEnd: vi.fn() });
  const touch = (type: string, xs: number[]) => {
    const e = new Event(type, { cancelable: true });
    Object.defineProperty(e, 'touches', { value: xs.map(clientX => ({ clientX, clientY: 30 })) });
    canvas.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect(touch('touchstart', [160, 240])).toBe(true);
  expect(touch('touchmove', [150, 250])).toBe(true);
  expect(onZoom).toHaveBeenCalledWith(100, 1);
  handler.updateOptions({ allowPan: false, allowPinchZoom: false });
  expect(touch('touchmove', [140, 260])).toBe(false);
  handler.destroy();
});
