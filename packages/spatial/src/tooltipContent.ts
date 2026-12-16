/** Defines tooltip content fields for chart, title, and rows. */

import {
  formatChartValue, createTranslator, type ChartTooltipContent, type ChartTooltipContext, type ChartTooltipOptions,
} from '@fae-suite/charts-core';
import type { SpatialChartOptions, SpatialTooltipDatum } from './SpatialChartTypes.js';

export function spatialTooltip(
  context: ChartTooltipContext,
  chart: SpatialChartOptions,
  options: ChartTooltipOptions,
): ChartTooltipContent | null {
  const datum = context.datum?.data as SpatialTooltipDatum | undefined;
  if (!datum) return null;
  const t = createTranslator(options.locale, options.messages);
  return {
    title: datum.seriesName,
    rows: [...(['x', 'y', 'z'] as const).map((axis) => ({
      id: axis,
      name: t(axis.toUpperCase()),
      value:
        options.formatPrice?.(datum.point[axis]) ??
        chart[`${axis}Axis`]?.format?.(datum.point[axis]) ??
        formatChartValue(datum.point[axis], options.locale ?? chart.locale, chart.maxDecimalPlaces),
    })), ...(datum.point.intensity == null ? [] : [{ id: 'intensity', name: t('Intensity'),
      value: formatChartValue(datum.point.intensity, options.locale ?? chart.locale, chart.maxDecimalPlaces) }]),
      ...(datum.point.vector ? [{ id: 'vector', name: t('Vector'),
        value: datum.point.vector.map(v => formatChartValue(v, options.locale ?? chart.locale, chart.maxDecimalPlaces)).join(' / ') }] : []),
      ...(datum.point.magnitude == null ? [] : [{ id: 'magnitude', name: t('Magnitude'),
      value: formatChartValue(datum.point.magnitude, options.locale ?? chart.locale, chart.maxDecimalPlaces) }])],
  };
}
