/** Installs browser shims and shared setup for the test runner. */

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = MockResizeObserver as typeof ResizeObserver;
globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => (
  setTimeout(callback, 0) as unknown as number
);
globalThis.cancelAnimationFrame = (id: number) => clearTimeout(id);

Element.prototype.getBoundingClientRect = () => ({
  x: 0,
  y: 0,
  width: 1024,
  height: 768,
  top: 0,
  left: 0,
  right: 1024,
  bottom: 768,
  toJSON: () => ({}),
});
