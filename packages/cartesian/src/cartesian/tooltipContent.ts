/** Defines tooltip content fields for chart, rows, and color. */

import {
  formatDate, formatChartValue, createTranslator, type ChartTooltipContent, type ChartTooltipContext, type ChartTooltipOptions,
} from '@fae-suite/charts-core';
import type { CartesianChartOptions, CartesianTooltipDatum } from './CartesianTypes.js';

export function cartesianTooltip(
  context: ChartTooltipContext,
  chart: CartesianChartOptions,
  options: ChartTooltipOptions,
): ChartTooltipContent | null {
  const datum = context.datum?.data as CartesianTooltipDatum | undefined;
  if (!datum?.values.length) return null;
  const formatTime = options.formatTime ?? chart.xAxis?.format;
  const locale = options.locale ?? chart.locale;
  const formatX = (x: number) => formatTime?.(x) ?? (chart.xAxis?.time
    ? formatDate(x, locale, { timeZone: 'UTC', ...chart.xAxis.time }) : formatChartValue(x, locale, chart.maxDecimalPlaces));
  const title = formatX(datum.x);
  return {
    title,
    rows: datum.values.flatMap((value) => {
      const series = chart.series.find((item) => item.id === value.id);
      const axis = series?.yAxis === 'right' ? chart.yAxisRight : chart.yAxis;
      const format = (price: number) => options.formatPrice?.(price) ?? axis?.format?.(price) ?? formatChartValue(price, options.locale ?? chart.locale, chart.maxDecimalPlaces);
      const bar = value.ohlc;
      if (bar) {
        const t = createTranslator(locale, options.messages);
        return (['Open', 'High', 'Low', 'Close', 'Volume'] as const).flatMap(field => {
          const key = field.toLowerCase() as 'open' | 'high' | 'low' | 'close' | 'volume';
          const reading = bar[key];
          if (reading == null) return [];
          return [{ id: value.id + ':' + key, name: datum.values.length > 1 ? value.name + ' ' + t(field) : t(field),
            color: value.color, value: key === 'volume' ? formatChartValue(reading, locale, chart.maxDecimalPlaces) : format(reading) }];
        });
      }
      return {
        id: value.id,
        name: value.x === datum.x ? value.name : value.name + ' (' + formatX(value.x) + ')',
        color: value.color,
        value: format(value.y),
      };
    }),
  };
}
