/** Checks that point index includes overlapping marks across cell boundaries and skips distant points. */

import { describe, expect, it } from 'vitest';
import { PointIndex } from '@fae-suite/charts-core';

describe('PointIndex', () => {
  it('includes overlapping marks across cell boundaries and skips distant points', () => {
    const index = new PointIndex();
    index.add(0, -1, 30, 5);
    index.add(1, 3, 32, 2);
    index.add(2, 300, 20, 3);
    index.add(3, NaN, 10, 3);
    expect(index.nearby(1, 33)).toEqual([0, 1]);
    expect(index.nearby(200, 200)).toEqual([]);
    expect(index.nearby(270, 20, 32)).toEqual([2]);
  });

  it('falls back to a full search for unbounded or very large hit areas', () => {
    const index = new PointIndex();
    index.add(0, 500, 500, 500);
    expect(index.nearby(1, 1)).toBeUndefined();
    expect(index.nearby(Infinity, 1)).toBeUndefined();
  });
});
