/** Defines tooltip content fields for chart, title, and rows. */

import {
  formatChartValue, createTranslator, type ChartTooltipContent, type ChartTooltipContext, type ChartTooltipOptions,
} from '@fae-suite/charts-core';
import type { HeatmapChartOptions, HeatmapTooltipDatum } from './HeatmapTypes.js';

export function heatmapTooltip(
  context: ChartTooltipContext,
  chart: HeatmapChartOptions<unknown>,
  options: ChartTooltipOptions,
): ChartTooltipContent | null {
  const datum = context.datum?.data as HeatmapTooltipDatum | undefined;
  if (!datum) return null;
  const t = createTranslator(options.locale, options.messages);
  return {
    title: chart.yAxis.format?.(datum.yCategory, datum.yIndex) ?? datum.yCategory,
    rows: [
      { id: 'x', name: t('X'), value: chart.xAxis.format?.(datum.xCategory, datum.xIndex) ?? datum.xCategory },
      {
        id: 'value',
        name: t('Value'),
        value: options.formatPrice?.(datum.value) ?? formatChartValue(datum.value, options.locale ?? chart.locale, chart.maxDecimalPlaces),
      },
    ],
  };
}
