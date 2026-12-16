/** Interpolates time-scale movement so scrolling can settle smoothly at its target. */

import { chartMotionScale, motionDisabled, motionPreference } from '../theme/motion.js';

export class TimeScaleScrollAnimation {
  private frame: number | null = null;
  private view: Window | null = null;

  start(view: Window | null, from: number, to: number, duration: number, update: (value: number) => void, host?: HTMLElement): void {
    this.cancel();
    const scope = host ?? view?.document?.documentElement;
    duration *= chartMotionScale(view, scope && view?.getComputedStyle?.(scope), scope);
    if (!view || duration <= 0) {
      update(to);
      return;
    }
    this.view = view;
    const preference = motionPreference(view);
    const start = view.performance.now();
    const animate = (time: number) => {
      const progress = motionDisabled(scope, preference) ? 1 : Math.min((time - start) / duration, 1);
      const eased = progress * (2 - progress);
      this.frame = progress < 1 ? view.requestAnimationFrame(animate) : null;
      if (this.frame === null) this.view = null;
      update(from + (to - from) * eased);
    };
    this.frame = view.requestAnimationFrame(animate);
  }

  cancel(): void {
    if (this.frame !== null) this.view?.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.view = null;
  }
}
