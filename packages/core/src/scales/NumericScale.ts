/** Provides numeric domain options, numeric domain, and numeric tick plan for numeric scale. */

import { localizeNumericText } from '../localization/NumericText.js';
import { chartDecimalPlaces, formatChartValue } from '../localization/format.js';
export type NumericScaleType = 'linear' | 'log';

export interface NumericDomainOptions {
  type?: NumericScaleType;
  min?: number;
  max?: number;
  includeZero?: boolean;
  padding?: number;
}

export interface NumericDomain {
  min: number;
  max: number;
}

const MIN_POSITIVE = 1e-12;

export function resolveNumericDomain(values: Iterable<number>, options: NumericDomainOptions = {}): NumericDomain {
  const logarithmic = options.type === 'log';
  let availableMin = Number.POSITIVE_INFINITY;
  let availableMax = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!Number.isFinite(value) || (logarithmic && value <= 0)) continue;
    availableMin = Math.min(availableMin, value);
    availableMax = Math.max(availableMax, value);
  }
  let min = Number.isFinite(options.min) ? Number(options.min) : availableMin;
  let max = Number.isFinite(options.max) ? Number(options.max) : availableMax;

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = logarithmic ? 1 : 0;
    max = logarithmic ? 10 : 1;
  }
  if (logarithmic) {
    min = Math.max(MIN_POSITIVE, min);
    max = Math.max(min, max);
  } else if (options.includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }

  if (min === max) {
    if (logarithmic) {
      min = Math.max(MIN_POSITIVE, min / 10);
      max *= 10;
    } else {
      const expansion = Math.max(Math.abs(min) * 0.05, 1);
      min -= expansion;
      max += expansion;
    }
  }

  const padding = Math.max(0, Math.min(0.45, Number(options.padding) || 0));
  if (padding > 0 && options.min == null && options.max == null) {
    if (logarithmic) {
      const logMin = Math.log10(min);
      const logMax = Math.log10(max);
      const amount = (logMax - logMin) * padding;
      min = 10 ** (logMin - amount);
      max = 10 ** (logMax + amount);
    } else {
      const amount = (max - min) * padding;
      min -= amount;
      max += amount;
    }
  }
  return { min, max };
}

function niceStep(span: number, targetCount: number, allowThree = false): number {
  const raw = Math.abs(span) / Math.max(1, targetCount);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(raw)) || Number.MIN_VALUE;
  const fraction = raw / power;
  if (allowThree) return power * (fraction < 1.5 ? 1 : fraction < 2.5 ? 2 : fraction < 4 ? 3 : fraction < 7 ? 5 : 10);
  const niceFraction = fraction <= 1.5 ? 1 : fraction <= 3 ? 2 : fraction <= 7 ? 5 : 10;
  return niceFraction * power;
}

export function numericTickPlan(domain: NumericDomain, divisions = 5, fixed: { min?: boolean; max?: boolean } = {}) {
  const { min, max } = domain;
  if (!(max > min)) return { min, max, values: [min] };
  const step = niceStep(max-min, Math.min(100, divisions), true);
  if (!Number.isFinite(step) || Math.max(Math.abs(min),Math.abs(max))/step >= 1e14)
    return { min, max, values: [min,max] };
  const round = (n: number) => Number(n.toPrecision(14));
  const first = Math.floor(round(min / step)), last = Math.ceil(round(max / step));
  const start = fixed.min ? min : round(first * step), end = fixed.max ? max : round(last * step);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return { min, max, values: [min,max] };
  const values = [start];
  for (let i = 1; i < last - first && i < 200; i++) {
    const value = round((first + i) * step);
    if (value > start && value < end) values.push(value);
  }
  values.push(end);
  return { min: start, max: end, values };
}

export class NumericScale {
  private domainMin = 0;
  private domainMax = 1;
  private rangeStart = 0;
  private rangeSpan = 1;
  private transformedMin = 0;
  private transformedSpan = 1;

  public constructor(
    public readonly type: NumericScaleType = 'linear',
    domain: NumericDomain = { min: 0, max: 1 },
    range: readonly [number, number] = [0, 1],
  ) {
    this.setDomain(domain.min, domain.max);
    this.setRange(range[0], range[1]);
  }

  public setDomain(min: number, max: number): void {
    if (!Number.isFinite(min) || !Number.isFinite(max)) throw new Error('Numeric scale domain must be finite.');
    if (this.type === 'log' && (min <= 0 || max <= 0))
      throw new Error('Logarithmic scale domains must be greater than zero.');
    if (min === max) throw new Error('Numeric scale domain must have a non-zero span.');
    this.domainMin = Math.min(min, max);
    this.domainMax = Math.max(min, max);
    this.transformedMin = this.transform(this.domainMin);
    this.transformedSpan = this.transform(this.domainMax) - this.transformedMin;
  }

  public setRange(start: number, end: number): void {
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error('Numeric scale range must be finite.');
    this.rangeStart = start;
    this.rangeSpan = end - start;
  }

  public getDomain(): NumericDomain {
    return { min: this.domainMin, max: this.domainMax };
  }

  public toPixel(value: number): number {
    if (!Number.isFinite(value) || (this.type === 'log' && value <= 0)) return Number.NaN;
    return this.rangeStart + ((this.transform(value) - this.transformedMin) / this.transformedSpan) * this.rangeSpan;
  }

  public fromPixel(pixel: number): number {
    const fraction = (pixel - this.rangeStart) / this.rangeSpan;
    const transformed = this.transformedMin + fraction * this.transformedSpan;
    return this.type === 'log' ? 10 ** transformed : transformed;
  }

  public ticks(targetCount = 6): number[] {
    const count = Math.max(2, Math.min(20, Math.round(targetCount)));
    return this.type === 'log' ? this.logTicks(count) : this.linearTicks(count);
  }

  private transform(value: number): number {
    return this.type === 'log' ? Math.log10(value) : value;
  }

  private linearTicks(targetCount: number): number[] {
    const step = niceStep(this.domainMax - this.domainMin, targetCount - 1);
    const start = Math.ceil(this.domainMin / step) * step;
    const end = Math.floor(this.domainMax / step) * step;
    const values: number[] = [];
    const precision = Math.max(0, -Math.floor(Math.log10(step)) + 2);
    for (let value = start, guard = 0; value <= end + step * 1e-9 && guard < 100; value += step, guard += 1) {
      // toFixed accepts at most 100 digits. Significant precision preserves
      // tiny finite values instead of rounding the entire domain to zero.
      const rounded = Number(precision <= 100 ? value.toFixed(precision) : value.toPrecision(15));
      if (Number.isFinite(rounded) && rounded >= this.domainMin && rounded <= this.domainMax &&
          rounded !== values[values.length - 1]) values.push(rounded);
      if (value + step === value) break;
    }
    if (values.length < 2) return [this.domainMin, this.domainMax];
    return values;
  }

  private logTicks(targetCount: number): number[] {
    const minExponent = Math.floor(Math.log10(this.domainMin));
    const maxExponent = Math.ceil(Math.log10(this.domainMax));
    const decadeCount = maxExponent - minExponent + 1;
    const multipliers = decadeCount <= targetCount / 2 ? [1, 2, 5] : [1];
    const values: number[] = [];
    for (let exponent = minExponent; exponent <= maxExponent; exponent += 1) {
      const power = 10 ** exponent;
      for (const multiplier of multipliers) {
        const value = multiplier * power;
        if (Number.isFinite(value) && value >= this.domainMin && value <= this.domainMax && value !== values[values.length - 1]) values.push(value);
      }
    }
    if (values.length < 2) return this.linearTicks(targetCount);
    if (values.length <= targetCount * 1.5) return values;
    const stride = Math.ceil(values.length / targetCount);
    return values.filter((_, index) => index % stride === 0);
  }
}

export function numericTickFormatter(ticks: readonly number[], locale?: string, maxDecimalPlaces?: number): (value: number) => string {
  const compact = (value: number) => formatNumericTick(value, locale, maxDecimalPlaces);
  if (new Set(ticks.map(compact)).size === ticks.length) return compact;
  const digits = chartDecimalPlaces(maxDecimalPlaces);
  return value => {
    const absolute = Math.abs(value);
    if (absolute >= 1e21) return localizeNumericText(value.toExponential(digits), locale);
    if (absolute > 0 && absolute < 0.01) return formatChartValue(value, locale, digits);
    return localizeNumericText(decimalTick(value, digits), locale);
  };
}

export function formatNumericTick(value: number, locale?: string, maxDecimalPlaces?: number): string {
  const absolute = Math.abs(value);
  const digits = chartDecimalPlaces(maxDecimalPlaces);
  if (absolute > 0 && absolute < 0.01) return formatChartValue(value, locale, digits);
  if (absolute >= 1e6) return localizeNumericText(value.toExponential(Math.min(1, digits)), locale);
  return localizeNumericText(decimalTick(value, maxDecimalPlaces === undefined ? absolute >= 100 ? 0 : absolute >= 10 ? 1 : digits : digits), locale);
}

function decimalTick(value: number, digits: number): string {
  const text = value.toFixed(digits).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
  return text === '-0' ? '0' : text;
}
