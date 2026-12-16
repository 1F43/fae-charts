/** Provides time scale visible range for scales. */

import { Range } from './TimeScaleRange.js';

export class TimeScaleVisibleRange {
  private readonly strict: Range | null;

  constructor(private readonly logical: Range | null) {
    this.strict = logical ? new Range(Math.floor(logical.left()), Math.ceil(logical.right())) : null;
  }

  strictRange(): Range | null {
    return this.strict;
  }

  logicalRange(): Range | null {
    return this.logical;
  }
}
