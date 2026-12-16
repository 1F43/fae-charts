/** Animates hover transitions without changing the chart data. */

import type { RenderContext } from '../rendering/RenderContext.js';

export class HoverMotion<T> {
  private current: T | null = null;
  private previous: T | null = null;
  private key: string | number | null = null;
  private started = 0;
  private last = 0;
  private strength = 0;
  private outgoing = 0;

  reset() {
    this.current = this.previous = this.key = null;
    this.strength = this.outgoing = 0;
  }

  draw(context: RenderContext, key: string | number | null, value: T | null, duration: number,
    paint: (value: T) => void): boolean {
    if (key === null && this.current === null && this.previous === null) return false;
    const now = performance.now();
    if (key !== this.key) {
      this.previous = this.current;
      this.outgoing = this.strength;
      this.started = now - Math.min(now - this.last, duration / 8);
      this.key = key;
    }
    this.last = now;
    this.current = value;
    const t = duration > 0 && context.setOpacity ? Math.min(1, (now - this.started) / duration) : 1;
    const fade = (1 - t) ** 3;
    this.strength = 1 - fade;
    if (fade === 0 || !this.outgoing) this.previous = null;
    if (this.previous !== null) {
      context.setOpacity?.(this.outgoing * fade);
      paint(this.previous);
    }
    if (value !== null && this.strength) {
      if (fade) context.setOpacity?.(this.strength);
      paint(value);
    }
    if (fade) context.setOpacity?.(1);
    return t < 1 && (this.previous !== null || value !== null);
  }
}
