/** Defines format fields for max decimal places. */

import { resolveLocale } from './locale.js';

// Bounded formatter reuse, keyed by locale and options; no shared current locale.
const numbers = new Map<string, Intl.NumberFormat>();
const dates = new Map<string, Intl.DateTimeFormat>();
function cached<T>(cache: Map<string, T>, key: string, create: () => T): T {
  const existing = cache.get(key);
  if (existing) return existing;
  const formatter = create();
  if (cache.size >= 64) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, formatter);
  return formatter;
}

export function formatNumber(value: number, requested?: string, options: Intl.NumberFormatOptions = {}): string {
  const { locale } = resolveLocale(requested);
  const hasPrecision =
    options.minimumFractionDigits !== undefined ||
    options.maximumFractionDigits !== undefined ||
    options.minimumSignificantDigits !== undefined ||
    options.maximumSignificantDigits !== undefined;
  const effective = hasPrecision ? options : { maximumSignificantDigits: 21, ...options };
  return cached(numbers, JSON.stringify([locale, effective]), () => new Intl.NumberFormat(locale, effective)).format(
    value,
  );
}

export interface ChartNumberFormatOptions {
  /** Maximum fractional digits for default chart labels and tooltips. Defaults to 2. */
  maxDecimalPlaces?: number;
}

export function chartDecimalPlaces(value = 2): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(20, Math.trunc(value))) : 2;
}

export function formatChartValue(value: number, locale?: string, maxDecimalPlaces?: number): string {
  if (!Number.isFinite(value)) return '–';
  const absolute = Math.abs(value);
  const maximumFractionDigits = chartDecimalPlaces(maxDecimalPlaces);
  const notation = absolute > 0 && absolute < Math.min(0.01, 10 ** -maximumFractionDigits) ? 'scientific' : 'standard';
  return formatNumber(value || 0, locale, { notation, maximumFractionDigits });
}

export function formatDate(value: Date | number, requested?: string, options: Intl.DateTimeFormatOptions = {}): string {
  const date = typeof value === 'number' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return '';
  const { locale } = resolveLocale(requested);
  return cached(dates, JSON.stringify([locale, options]), () => new Intl.DateTimeFormat(locale, options)).format(date);
}
