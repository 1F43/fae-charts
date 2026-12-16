/** Checks that numeric scale rounds free axis limits and preserves fixed limits. */

import { describe, expect, it } from 'vitest';
import { numericTickPlan, NumericScale, resolveNumericDomain } from '@fae-suite/charts-core';

describe('NumericScale', () => {
  it('rounds free axis limits and preserves fixed limits', () => {
    expect(numericTickPlan({ min: 0.2, max: 17 })).toEqual({ min: 0, max: 18, values: [0,3,6,9,12,15,18] });
    expect(numericTickPlan({ min: -4, max: 5 },5,{ min: true, max: true }).values).toEqual([-4,-2,0,2,4,5]);
    expect(numericTickPlan({ min: 1e15, max: 1e15+1 }).values).toEqual([1e15,1e15+1]);
  });

  it.each([1e-100, 1e-200, 1e-300])('produces finite distinct ticks for a tiny domain starting at %s', (min) => {
    const ticks = new NumericScale('linear', { min, max: min * 2 }).ticks(5);
    expect(ticks.length).toBeGreaterThan(1);
    expect(ticks.every(Number.isFinite)).toBe(true);
    expect(new Set(ticks).size).toBe(ticks.length);
    expect(ticks.every((tick) => tick >= min * (1 - 1e-12) && tick <= min * 2 * (1 + 1e-12))).toBe(true);
  });
  it('maps and inverts a linear numeric domain', () => {
    const scale = new NumericScale('linear', { min: 10, max: 20 }, [0, 100]);
    expect(scale.toPixel(15)).toBe(50);
    expect(scale.fromPixel(75)).toBe(17.5);
    expect(scale.ticks(5)).toEqual([10, 12, 14, 16, 18, 20]);
  });

  it('maps logarithmic domains and rejects non-positive domains', () => {
    const scale = new NumericScale('log', { min: 1, max: 1000 }, [0, 300]);
    expect(scale.toPixel(10)).toBeCloseTo(100);
    expect(scale.fromPixel(200)).toBeCloseTo(100);
    expect(scale.ticks(4)).toEqual([1, 10, 100, 1000]);
    expect(() => new NumericScale('log', { min: 0, max: 10 })).toThrow(/greater than zero/);
  });

  it('ignores values that cannot be represented by a logarithmic axis', () => {
    expect(resolveNumericDomain([-2, 0, 0.5, 50], { type: 'log' })).toEqual({ min: 0.5, max: 50 });
  });
});
