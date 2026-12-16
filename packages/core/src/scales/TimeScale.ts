/** Connects time scale options, time scale domain, and time scale range for time scale. */

import { defaultTimeScaleOptions, type TimeScaleOptions, type TimeScaleUpdateInfo } from './TimeScaleOptions.js';
import { TimeScaleDomain } from './TimeScaleDomain.js';
import { Range } from './TimeScaleRange.js';
import { TimeScaleScrollAnimation } from './TimeScaleScrollAnimation.js';
import { TimeScaleVisibleRange } from './TimeScaleVisibleRange.js';

export { defaultTimeScaleOptions, Range, type TimeScaleOptions, type TimeScaleUpdateInfo };

export class TimeScale {
  private _width = 0;
  private readonly domain = new TimeScaleDomain();
  private _barSpacing: number;
  private _rightOffset: number;
  private readonly scrollAnimation = new TimeScaleScrollAnimation();
  private _options: TimeScaleOptions;

  private _visibleRange: TimeScaleVisibleRange;
  private _visibleRangeInvalidated = true;

  private gesture:
    | { kind: 'scroll'; x: number; offset: number }
    | { kind: 'scale'; x: number; spacing: number }
    | null = null;

  onVisibleRangeChanged?: (range: Range | null) => void;
  onBarSpacingChanged?: (barSpacing: number) => void;
  onRightOffsetChanged?: (rightOffset: number) => void;

  constructor(
    options?: Partial<TimeScaleOptions>,
    private readonly getWindow: () => Window | null = () => globalThis.window,
    private readonly motionHost?: HTMLElement,
  ) {
    const merged = { ...defaultTimeScaleOptions, ...options };
    this._options = merged;
    this._barSpacing = merged.barSpacing;
    this._rightOffset = merged.rightOffset;
    this._visibleRange = new TimeScaleVisibleRange(null);
  }

  /**
   * Update scale constraints without replacing the scale instance or the
   * user's current viewport. Interaction controllers retain this instance,
   * while reset() picks up the new configured spacing and offset.
   */
  applyOptions(options: Partial<TimeScaleOptions>): void {
    this._options = { ...this._options, ...options };
    this._visibleRangeInvalidated = true;
    this._correctBarSpacing();
    this._correctOffset();
  }

  barSpacing(): number {
    return this._barSpacing;
  }
  rightOffset(): number {
    return this._rightOffset;
  }

  setRightEdgeIsLatest(isLatest: boolean): void {
    if (this.domain.rightEdgeIsLatest === isLatest) return;
    this.domain.rightEdgeIsLatest = isLatest;
    this._correctOffset();
    this._visibleRangeInvalidated = true;
  }
  width(): number {
    return this._width;
  }

  baseIndex(): number {
    return this.domain.baseIndex ?? 0;
  }

  isEmpty(): boolean {
    return this._width === 0 || this.domain.baseIndex === null;
  }

  update(info: TimeScaleUpdateInfo): void {
    this.domain.update(info);
    this._visibleRangeInvalidated = true;
    this._correctOffset();
  }

  reset(): void {
    this._visibleRangeInvalidated = true;
    this._barSpacing = this._options.barSpacing;
    this._rightOffset = this._options.rightOffset;
    this._correctOffset();
  }

  setWidth(newWidth: number): void {
    if (!isFinite(newWidth) || newWidth <= 0) return;
    if (this._width === newWidth) return;

    const oldWidth = this._width;
    this._width = newWidth;
    this._visibleRangeInvalidated = true;

    if (this._options.lockVisibleTimeRangeOnResize && oldWidth !== 0) {
      this._barSpacing = (this._barSpacing * newWidth) / oldWidth;
    }

    this._correctBarSpacing();
    this._correctOffset();
  }

  /**
   * Convert a bar index to a pixel X coordinate.
   *
   * Formula: coordinate = width - (deltaFromRight + 0.5) * barSpacing - 1
   * where deltaFromRight = baseIndex + rightOffset - index
   */
  indexToCoordinate(index: number): number {
    return Number.isInteger(index) ? this.logicalToCoordinate(index) : 0;
  }

  /**
   * Convert a logical bar position to a pixel X coordinate.
   * Unlike indexToCoordinate, this accepts fractional values so drawing
   * anchors can stay attached to chart-space positions between observations.
   */
  logicalToCoordinate(logical: number): number {
    if (this.isEmpty() || !Number.isFinite(logical)) return 0;
    const baseIndex = this.baseIndex();
    const deltaFromRight = baseIndex + this._rightOffset - logical;
    return this._width - (deltaFromRight + 0.5) * this._barSpacing - 1;
  }

  /**
   * Convert a pixel X coordinate to a bar index (integer).
   */
  coordinateToIndex(x: number): number {
    return Math.ceil(this._coordinateToFloatIndex(x));
  }

  /**
   * Convert a pixel X coordinate to a fractional logical bar position.
   */
  coordinateToLogical(x: number): number {
    // The integer hit-test index uses bar edges; drawing coordinates use bar
    // centres (the +0.5 in logicalToCoordinate). Undo that centre offset here
    // so pixel -> logical -> pixel is an identity, including between bars.
    return this._coordinateToFloatIndex(x) + 0.5;
  }

  /**
   * Convert a pixel X coordinate to a fractional bar index.
   */
  private _coordinateToFloatIndex(x: number): number {
    const deltaFromRight = (this._width - 1 - x) / this._barSpacing;
    const baseIndex = this.baseIndex();
    const index = baseIndex + this._rightOffset - deltaFromRight;
    // Round to six decimal places to limit floating point error.
    return Math.round(index * 1000000) / 1000000;
  }

  visibleStrictRange(): Range | null {
    this._updateVisibleRange();
    return this._visibleRange.strictRange();
  }

  visibleLogicalRange(): Range | null {
    this._updateVisibleRange();
    return this._visibleRange.logicalRange();
  }

  visibleBarCount(): number {
    this._updateVisibleRange();
    const range = this._visibleRange.strictRange();
    if (range === null) return 0;
    return Math.max(0, range.right() - range.left() + 1);
  }

  private _updateVisibleRange(): void {
    if (!this._visibleRangeInvalidated) return;
    this._visibleRangeInvalidated = false;

    if (this.isEmpty()) {
      this._visibleRange = new TimeScaleVisibleRange(null);
      return;
    }

    const baseIndex = this.baseIndex();
    const newBarsLength = this._width / this._barSpacing;
    const rightBorder = this._rightOffset + baseIndex;
    const leftBorder = rightBorder - newBarsLength + 1;
    const logicalRange = new Range(leftBorder, rightBorder);
    this._visibleRange = new TimeScaleVisibleRange(logicalRange);

    this.onVisibleRangeChanged?.(this._visibleRange.strictRange());
  }

  setBarSpacing(newBarSpacing: number): void {
    const oldBarSpacing = this._barSpacing;
    this._barSpacing = newBarSpacing;
    this._correctBarSpacing();
    this._visibleRangeInvalidated = true;

    if (this._options.rightOffsetPixels !== undefined && oldBarSpacing !== 0) {
      const newRightOffset = (this._rightOffset * oldBarSpacing) / this._barSpacing;
      this._rightOffset = newRightOffset;
    }

    this._correctOffset();
    this.onBarSpacingChanged?.(this._barSpacing);
  }

  private _correctBarSpacing(): void {
    const spacing = this.domain.clampSpacing(this._barSpacing, this._width, this._options);
    if (this._barSpacing !== spacing) {
      this._barSpacing = spacing;
      this._visibleRangeInvalidated = true;
    }
  }

  setRightOffset(offset: number): void {
    this._rightOffset = offset;
    this._correctOffset();
    this._visibleRangeInvalidated = true;
    this.onRightOffsetChanged?.(this._rightOffset);
  }

  private _correctOffset(): void {
    const offset = this.domain.clampOffset(this._rightOffset, this._width, this._barSpacing, this._options);
    if (offset !== this._rightOffset) {
      this._rightOffset = offset;
      this._visibleRangeInvalidated = true;
    }
  }

  /**
   * Zoom in/out around a specific X coordinate.
   * Applies a linear change to the current bar spacing.
   *
   * @param zoomPoint - X pixel coordinate to zoom around
   * @param scale - Zoom value: positive = zoom in (bigger bars), negative = zoom out
   *                At scale=1: barSpacing grows by 10% for a gentle zoom.
   */
  zoom(zoomPoint: number, scale: number): void {
    const anchor = this._options.rightBarStaysOnScroll ? null : this._coordinateToFloatIndex(zoomPoint);
    this.setBarSpacing(this._barSpacing + scale * (this._barSpacing / 10));
    if (anchor !== null) {
      this.setRightOffset(this._rightOffset + (anchor - this._coordinateToFloatIndex(zoomPoint)));
    }
  }

  startScroll(x: number): void {
    if (this.gesture || this.isEmpty()) return;
    this.gesture = { kind: 'scroll', x, offset: this._rightOffset };
  }

  scrollTo(x: number): void {
    if (this.gesture?.kind !== 'scroll') return;
    this._rightOffset = this.gesture.offset + (this.gesture.x - x) / this._barSpacing;
    this._visibleRangeInvalidated = true;
    this._correctOffset();
  }

  endScroll(): void {
    if (this.gesture?.kind === 'scroll') this.gesture = null;
  }

  startScale(x: number): void {
    this.endScroll();
    if (this.gesture || this.isEmpty()) return;
    this.gesture = { kind: 'scale', x, spacing: this._barSpacing };
  }

  scaleTo(x: number): void {
    if (this.gesture?.kind !== 'scale') return;
    const current = clamp(this._width - x, 0, this._width);
    const initial = clamp(this._width - this.gesture.x, 0, this._width);
    if (current && initial) this.setBarSpacing((this.gesture.spacing * current) / initial);
  }

  endScale(): void {
    if (this.gesture?.kind === 'scale') this.gesture = null;
  }

  scrollToRealTime(): void {
    this.scrollToOffsetAnimated(this._options.rightOffset);
  }

  /** Move to the oldest data while preserving the current zoom level. */
  scrollToBeginning(animate = true): void {
    if (this.domain.barCount === 0 || this._width === 0 || this._barSpacing <= 0) return;
    const targetOffset = this.domain.beginningOffset(this._width, this._barSpacing);
    this.scrollToOffsetAnimated(targetOffset, animate ? undefined : 0);
  }

  /** Move to the newest data while preserving the current zoom level. */
  scrollToLatest(animate = true): void {
    if (this.domain.barCount === 0) return;
    this.scrollToOffsetAnimated(this._options.rightOffset, animate ? undefined : 0);
  }

  scrollToOffsetAnimated(offset: number, animationDuration = 400): void {
    if (!isFinite(offset)) throw new RangeError('offset must be finite');

    this.scrollAnimation.start(
      this.getWindow(), this._rightOffset, offset, animationDuration,
      value => this.setRightOffset(value), this.motionHost,
    );
  }

  cancelAnimation(): void {
    this.scrollAnimation.cancel();
  }

  fitContent(): void {
    if (this.domain.barCount === 0 || this._width === 0) return;

    const targetBarSpacing = this._width / this.domain.barCount;
    const clampedBarSpacing = Math.max(
      this._options.minBarSpacing,
      Math.min(this._options.maxBarSpacing, targetBarSpacing),
    );

    this._barSpacing = clampedBarSpacing;
    this._visibleRangeInvalidated = true;
    this._correctBarSpacing();

    this._rightOffset = 0;
    this._correctOffset();

    this.onBarSpacingChanged?.(this._barSpacing);
    this.onRightOffsetChanged?.(this._rightOffset);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
