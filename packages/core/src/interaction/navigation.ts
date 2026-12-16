/** Provides axis domain, chart windows, and invalidate for navigation. */

import { CartesianChartInteraction, type CartesianNavigationLayout, type CartesianNavigationTarget } from './CartesianChartInteraction.js';
import type { NumericDomain } from '../scales/NumericScale.js';

export interface ChartNavigationOptions {
  pan?: boolean;
  zoom?: boolean;
}

export type AxisDomain = NumericDomain;
export type ChartWindows = { x: AxisDomain; y: AxisDomain };
type Axis = keyof ChartWindows;
type NavigationBounds = Omit<CartesianNavigationLayout, 'x' | 'y' | 'yType'>;

export function bindChartNavigation(target: CartesianNavigationTarget) {
  let input: CartesianChartInteraction | undefined;
  let element: HTMLElement | undefined;
  let pan = false, zoom = false;
  let invalidate = () => {};
  return {
    update(surface: HTMLElement, options?: ChartNavigationOptions, render = () => {}) {
      invalidate = render;
      const allowPan = !!options?.pan, allowZoom = !!options?.zoom;
      if (surface === element && pan === allowPan && zoom === allowZoom) return;
      input?.destroy();
      element = surface;
      pan = allowPan;
      zoom = allowZoom;
      input = pan || zoom ? new CartesianChartInteraction(surface, target, () => invalidate(), { allowPan, allowZoom }) : undefined;
    },
    cancelMomentum() { input?.cancelMomentum(); },
    reset() {
      if (input) input.reset();
      else { target.resetView(); invalidate(); }
    },
    dispose() { input?.destroy(); input = undefined; element = undefined; },
  };
}

export function createWindowNavigation(
  bounds: () => NavigationBounds | null,
  limits: () => ChartWindows,
  apply: (windows: ChartWindows) => void,
  minimumSpan: (axis: Axis) => number = () => 1,
) {
  let current: ChartWindows | undefined;
  const getWindows = () => current ?? limits();

  function fit(axis: Axis, domain: AxisDomain, limit: AxisDomain) {
    if (!Number.isFinite(domain.min) || !Number.isFinite(domain.max)) return limit;
    const span = Math.min(limit.max - limit.min, Math.max(minimumSpan(axis), domain.max - domain.min));
    const min = Math.min(limit.max - span, Math.max(limit.min, domain.min));
    return { min, max: min + span };
  }

  function setInteractionDomains(next: Partial<ChartWindows>) {
    const before = getWindows(), full = limits();
    const x = next.x ? fit('x', next.x, full.x) : before.x;
    const y = next.y ? fit('y', next.y, full.y) : before.y;
    if (x.min === before.x.min && x.max === before.x.max && y.min === before.y.min && y.max === before.y.max) return;
    current = { x, y };
    apply(current);
  }

  function shift(axis: Axis, pixels: number) {
    const layout = bounds();
    if (!layout || !pixels) return;
    const width = axis === 'x' ? layout.right - layout.left : layout.bottom - layout.top;
    if (width <= 0) return;
    const reverse = axis === 'x' ? !layout.xReversed : layout.yReversed;
    const { min, max } = getWindows()[axis];
    const delta = pixels / width * (max - min) * (reverse ? -1 : 1);
    setInteractionDomains({ [axis]: { min: min + delta, max: max + delta } });
  }

  function zoom(axis: Axis, position: number, scale: number) {
    const layout = bounds();
    if (!layout || !scale) return;
    const start = axis === 'x' ? layout.left : layout.bottom;
    const end = axis === 'x' ? layout.right : layout.top;
    if (start === end) return;
    const reversed = axis === 'x' ? layout.xReversed : layout.yReversed;
    const relative = Math.min(1, Math.max(0, (position - start) / (end - start)));
    const ratio = reversed ? 1 - relative : relative;
    const { min, max } = getWindows()[axis];
    const oldSpan = max - min;
    const span = Math.max(minimumSpan(axis), oldSpan / Math.max(0.1, 1 + scale / (axis === 'x' ? 10 : 1)));
    const left = min + (oldSpan - span) * ratio;
    setInteractionDomains({ [axis]: { min: left, max: left + span } });
  }

  return {
    getWindows,
    getInteractionLayout() {
      const layout = bounds();
      return layout && { ...layout, ...getWindows(), yType: 'linear' as const };
    },
    setInteractionDomains,
    panHorizontal: (pixels: number) => shift('x', pixels),
    panVertical: (pixels: number) => shift('y', pixels),
    zoomHorizontalAt: (position: number, scale: number) => zoom('x', position, scale),
    zoomVerticalAt: (position: number, scale: number) => zoom('y', position, scale),
    resetView() {
      if (!current) return;
      current = undefined;
      apply(limits());
    },
  } satisfies CartesianNavigationTarget & { getWindows(): ChartWindows };
}
