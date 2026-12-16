/** Declares x to coordinate and y to coordinate operations for numeric heatmap types. */

/** A numeric domain rectangle; signed value selects one of two magnitude ramps. */
export interface NumericHeatmapCell {
  xStart: number;
  xEnd: number;
  yStart: number;
  yEnd: number;
  value: number;
}

export interface NumericHeatmapProjection {
  bounds: { left: number; top: number; right: number; bottom: number };
  xToCoordinate(value: number): number;
  yToCoordinate(value: number): number;
}

export interface NumericHeatmapStyle {
  /** At least one CSS color. Stops are equally spaced from low to high magnitude. */
  positiveColors: readonly string[];
  /** Defaults to positiveColors. Sign is a generic channel, not a market side. */
  negativeColors?: readonly string[];
  /** Visible uses the largest eligible magnitude intersecting the clip bounds. */
  normalization?: 'visible' | 'fixed';
  /** Required positive finite normalization ceiling when normalization is fixed. */
  maximum?: number;
  /** Inclusive magnitude filters, applied before automatic normalization. */
  minimumValue?: number;
  maximumValue?: number;
  /** Multiplies palette alpha, in [0, 1]. Defaults to 1. */
  opacity?: number;
  radius?: number;
  /** Saturate the upper portion of the observed magnitude range, in [0, 100]. */
  upperCutoffPercent?: number;
  /** Raise the lower color bound within the observed range, in [0, 100]. */
  contrastPercent?: number;
  /** Optional nonlinear color scale; value is a positive gamma exponent. */
  powerScale?: { enabled: boolean; value: number };
  /** Fade low normalized magnitudes, multiplying the supplied palette alpha. */
  lowLevelTransparency?: boolean;
  /** Minimum intensity alpha when lowLevelTransparency is true; [0, 1], default 0.
   * Multiplied by opacity and palette alpha. Does not create zero/missing cells. */
  lowLevelOpacity?: number;
  /** Opaque host backdrop used only by minimumContrastRatio. Supports CSS colors. */
  backgroundColor?: string;
  /** Optional composited luminance contrast floor, [1, 21]; default 1 (disabled).
   * Tints insufficiently contrasting colors towards white/black without changing
   * alpha, magnitude normalization or filters. Low alpha may limit achievable contrast. */
  minimumContrastRatio?: number;
  /** Highlight magnitudes at or above this threshold instead of excluding them. */
  highlightAbove?: number;
  highlightColor?: string;
  /** Vertical color interpolation only between contiguous, same-sign cells. */
  smoothing?: 'auto' | 'manual' | 'none';
  /** Manual interpolation strength, in [0, 100]. Auto adapts to pixel row height. */
  smoothingAmount?: number;
  /** Zero is absent by default; enabling it paints the positive ramp's first stop. */
  showZero?: boolean;
}

export interface NumericHeatmapRenderResult {
  drawnCells: number;
  /** Actual normalization ceiling; zero when there is no eligible magnitude. */
  maximum: number;
  /** Effective color bounds after contrast and upper-cutoff adjustments. */
  colorMinimum: number;
  colorMaximum: number;
}
