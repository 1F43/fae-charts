/** Coordinates chart animation with surface visibility and motion preferences. */

import { navigationDuration } from './NavigationMotion.js';

const reveals = {
  across: ['inset(0 100% 0 0)', 'inset(0 0% 0 0)'],
  up: ['inset(100% 0 0 0)', 'inset(0% 0 0 0)'],
  down: ['inset(0 0 100% 0)', 'inset(0 0 0% 0)'],
  outward: ['circle(0% at center)', 'circle(72% at center)'],
};

export type ChartReveal = keyof typeof reveals;
export const motionMarkLimit = 512;

export function markProgress(progress: number, index: number, count: number) {
  if (progress >= 1 || count <= 1) return progress;
  return Math.min(1, Math.max(0, (3 * progress - index / (count - 1)) / 2));
}

export function animateChartEntry(canvas: HTMLCanvasElement, duration = navigationDuration(canvas, 'animationDuration'), reveal: ChartReveal = 'across') {
  if (!duration || !canvas.animate) return;
  return canvas.animate({ clipPath: reveals[reveal] }, { duration, easing: 'ease-out' });
}

export class ChartTween {
  private readonly changes: ((t: number) => void)[] = [];

  number(from: unknown, to: unknown, write: (value: number) => void) {
    if (typeof from !== 'number' || typeof to !== 'number' || from === to ||
        !Number.isFinite(from) || !Number.isFinite(to)) return;
    this.changes.push(t => write(t === 1 ? to : from + (to - from) * t));
  }

  get changed() { return this.changes.length > 0; }

  sample(progress: number) {
    for (const change of this.changes) change(progress);
  }
}

export class ChartMotion {
  private snapshot?: HTMLCanvasElement;
  private frame?: number;
  private animation?: Animation;
  private paint?: (progress: number) => void;
  private last = -Infinity;
  private rapid = false;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get revealing() { return this.animation != null && !this.snapshot; }
  get drawing() { return this.paint !== undefined; }

  update(duration: number, paint: (progress: number) => void, reveal?: ChartReveal) {
    const view = this.canvas.ownerDocument.defaultView;
    this.cancel();
    if (!view || !(duration > 0)) { paint(1); return; }
    const now = view.performance.now();
    const rapid = now - this.last < duration;
    this.last = now;
    const streaming = rapid && this.rapid;
    this.rapid = rapid;
    if (streaming) { paint(1); return; }
    if (!reveal) return this.run(view, duration, paint, now);

    // Retain one previous frame for expensive scenes. Streaming updates paint directly.
    if (rapid || !this.canvas.animate || !this.canvas.parentNode) { paint(1); return; }
    const copy = this.canvas.ownerDocument.createElement('canvas');
    copy.width = this.canvas.width;
    copy.height = this.canvas.height;
    copy.getContext('2d')!.drawImage(this.canvas, 0, 0);
    paint(1);
    copy.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit';
    copy.setAttribute('aria-hidden', 'true');
    this.canvas.after(copy);
    this.snapshot = copy;
    const animation = this.animation = copy.animate({ clipPath: [...reveals[reveal]].reverse() }, { duration, easing: 'ease-out' });
    const clear = () => { if (this.snapshot === copy) { copy.remove(); this.snapshot = this.animation = undefined; } };
    animation.finished.then(clear, clear);
  }

  play(duration: number, paint: (progress: number) => void, reveal?: ChartReveal) {
    this.cancel();
    const view = this.canvas.ownerDocument.defaultView;
    if (!view || !(duration > 0)) { paint(1); return; }
    const start = view.performance.now();
    const rapid = start - this.last < duration;
    this.last = start;
    this.rapid = false;
    if (rapid || reveal) {
      paint(1);
      if (!rapid && reveal) {
        const animation = this.animation = animateChartEntry(this.canvas, duration, reveal);
        const clear = () => { if (this.animation === animation) this.animation = undefined; };
        animation?.finished.then(clear, clear);
        return animation;
      }
      return;
    }
    this.run(view, duration, paint);
    return undefined;
  }

  private run(view: Window, duration: number, paint: (progress: number) => void, first?: number) {
    this.paint = paint;
    const tick = (now: number) => {
      first ??= now;
      const t = Math.min(1, Math.max(0, (now - first) / duration));
      if (t === 1) { this.frame = undefined; this.paint = undefined; }
      else this.frame = view.requestAnimationFrame(tick);
      if (t > 0) paint(t * (2 - t));
    };
    this.frame = view.requestAnimationFrame(tick);
    paint(0);
  }

  finish() {
    const paint = this.paint;
    this.cancel();
    paint?.(1);
  }

  cancel() {
    if (this.frame != null) this.canvas.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    this.snapshot?.remove();
    this.snapshot = undefined;
    this.animation?.cancel();
    this.animation = this.paint = this.frame = undefined;
  }
}
