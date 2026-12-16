/** Defines time scale domain fields for base index. */

import type { TimeScaleOptions, TimeScaleUpdateInfo } from './TimeScaleOptions.js';

export class TimeScaleDomain {
  baseIndex: number | null = null;
  barCount = 0;
  rightEdgeIsLatest = true;
  private firstIndex = 0;

  update(info: TimeScaleUpdateInfo): void {
    this.baseIndex = info.baseIndex;
    this.barCount = info.barCount;
    this.firstIndex = info.firstDataIndex ?? 0;
  }

  beginningOffset(width: number, spacing: number): number {
    return this.firstIndex - (this.baseIndex ?? 0) - 1 + width / spacing;
  }

  clampSpacing(spacing: number, width: number, options: TimeScaleOptions): number {
    const min =
      options.fixLeftEdge && options.fixRightEdge && this.barCount > 0 ? width / this.barCount : options.minBarSpacing;
    const max = options.maxBarSpacing > 0 ? options.maxBarSpacing : width * 0.5;
    return Math.max(min, Math.min(max, spacing));
  }

  clampOffset(offset: number, width: number, spacing: number, options: TimeScaleOptions): number {
    let minimum = -Infinity;
    if (this.baseIndex !== null) {
      minimum = options.fixLeftEdge
        ? this.beginningOffset(width, spacing)
        : this.firstIndex - this.baseIndex - 1 + Math.min(2, this.barCount);
      if (options.fixLeftEdge && offset < minimum) offset = minimum;
    }

    const configuredMax = Number(options.maxRightOffset);
    const hasLimit = Number.isFinite(configuredMax);
    if ((width === 0 || this.baseIndex === null) && !options.fixRightEdge && !hasLimit) return offset;

    let maximum = Infinity;
    if (options.fixRightEdge) maximum = hasLimit ? Math.min(0, configuredMax) : 0;
    else if (hasLimit) maximum = configuredMax;
    else if (this.rightEdgeIsLatest) {
      // Keep the last bar inside the pane even when bars are narrower than one pixel.
      const lastBarX = Math.min(width / 2, Math.max(1, spacing * (Math.min(2, this.barCount) - 0.5) - 1));
      maximum = (width - 1 - lastBarX) / spacing - 0.5;
    }
    const upperBound = Math.max(minimum, maximum);
    return offset > upperBound ? upperBound : offset;
  }
}
