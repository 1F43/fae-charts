/** Maps dashboard curve settings to line interpolation options. */

import type { LineSeriesOption } from './model.js';
import { defaultLineInterpolation, type LineInterpolation } from '@fae-suite/charts-core';

export interface CurveOptions {
  interpolation?: LineInterpolation;
  step?: LineSeriesOption['step'];
}

export function curveOptions({ interpolation, step }: CurveOptions, horizontal = false): LineSeriesOption {
  return {
    smooth: (interpolation ?? (step === undefined ? defaultLineInterpolation : 'linear')) === 'smooth',
    smoothMonotone: horizontal ? 'y' : 'x',
    step: interpolation === undefined ? step : interpolation === 'step-middle' ? 'middle'
      : interpolation === 'step-before' ? 'start' : interpolation === 'step-after' ? 'end' : false,
  };
}
