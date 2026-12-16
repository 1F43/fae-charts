/** Formats numeric values for dashboard labels and tooltips. */

import { formatChartValue } from '@fae-suite/charts-core';

export function dashboardValue(value: unknown, maxDecimalPlaces?: number): string {
  if (Array.isArray(value)) return value.map(item => dashboardValue(item, maxDecimalPlaces)).join(' · ');
  if (typeof value === 'number') return formatChartValue(value, undefined, maxDecimalPlaces);
  return value == null ? '–' : String(value);
}
