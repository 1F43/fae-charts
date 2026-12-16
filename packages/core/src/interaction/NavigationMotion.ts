/** Provides wheel zoom delta, navigation duration, and scale for navigation motion. */

import { chartMotionScale, motionDisabled, motionPreference } from '../theme/motion.js';
import { chartPresentationKeys, defaultChartPresentation } from '../theme/appearance.js';

export function wheelZoomDelta(event: WheelEvent, pageSize = 300) {
  const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? pageSize : 1;
  return event.deltaY * unit;
}

export function navigationDuration(element: HTMLElement, phase: 'animationDuration' | 'animationUpdateDuration' = 'animationUpdateDuration'): number {
  const win = element.ownerDocument.defaultView;
  if (!win?.requestAnimationFrame) return 0;
  const css = win.getComputedStyle(element);
  const scale = chartMotionScale(win, css, element);
  if (!scale) return 0;
  const raw = css.getPropertyValue(chartPresentationKeys[phase]).trim();
  const duration = parseFloat(raw) * (/[^m]s$/.test(raw) ? 1000 : 1);
  return scale * (Number.isFinite(duration) ? Math.max(0, duration) : defaultChartPresentation[phase]);
}

export class NavigationMotion {
  private frame?: number;
  private preference?: MediaQueryList;
  private pending = 0;
  private last = 0;
  private end = 0;
  private key = '';
  private apply?: (increment: number) => void;

  constructor(private readonly element: HTMLElement) {}

  cancel() {
    if (this.frame !== undefined) this.element.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = this.apply = undefined;
    this.pending = 0;
  }

  push(key: string, delta: number, apply: (increment: number) => void) {
    if (!Number.isFinite(delta) || !delta) return;
    if (key !== this.key || delta * this.pending < 0) this.cancel();
    const win = this.element.ownerDocument.defaultView;
    const duration = navigationDuration(this.element);
    if (!win || !duration) { this.cancel(); apply(delta); return; }
    this.key = key;
    this.apply = apply;
    this.pending += delta;
    const now = win.performance.now();
    this.end = now + duration;
    if (this.frame === undefined) {
      this.preference = motionPreference(win);
      this.last = now;
      this.frame = win.requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number) => {
    this.frame = undefined;
    const disabled = motionDisabled(this.element, this.preference);
    const t = disabled ? 1 : Math.max(0, Math.min(1, (now - this.last) / Math.max(1, this.end - this.last)));
    const step = t >= 1 ? this.pending : this.pending * t * (2 - t);
    this.last = Math.max(this.last, now);
    this.pending -= step;
    if (this.pending) this.frame = this.element.ownerDocument.defaultView?.requestAnimationFrame(this.tick);
    if (step) this.apply?.(step);
  };
}

