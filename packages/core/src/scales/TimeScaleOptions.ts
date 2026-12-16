/** Defines time scale options fields for bar spacing, right offset, and right offset pixels. */

export interface TimeScaleOptions {
  barSpacing: number;
  rightOffset: number;
  rightOffsetPixels?: number; // optional pixel-based offset
  minBarSpacing: number;
  maxBarSpacing: number;
  fixLeftEdge: boolean;
  fixRightEdge: boolean;
  /** Optional upper bound for the right offset, in bars. */
  maxRightOffset?: number;
  lockVisibleTimeRangeOnResize: boolean;
  rightBarStaysOnScroll: boolean;
}

export const defaultTimeScaleOptions: TimeScaleOptions = {
  barSpacing: 12,
  rightOffset: 2,
  minBarSpacing: 0.5,
  maxBarSpacing: 1000,
  fixLeftEdge: false,
  fixRightEdge: false,
  lockVisibleTimeRangeOnResize: false,
  rightBarStaysOnScroll: false, // false = zoom anchors to cursor position
};

export interface TimeScaleUpdateInfo {
  /** Index of the last bar (data.length - 1) */
  baseIndex: number | null;
  /** Total number of bars */
  barCount: number;
  /** Index of the first bar with actual data (for fixLeftEdge) */
  firstDataIndex?: number;
}
