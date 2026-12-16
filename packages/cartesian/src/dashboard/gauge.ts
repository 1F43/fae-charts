/** Defines gauge fields for min, max, and unit. */

import { dashboardValue } from './format.js';
import { presentationOf, percentage, defaultChartMetrics } from '@fae-suite/charts-core';
import type { DashboardOptions } from './mount.js';

export interface GaugeOptions {
  min?: number;
  max?: number;
  unit?: string;
  showNeedle?: boolean;
  divisions?: number;
}

export function gaugeChart(name: string, value: number, options: GaugeOptions = {}): DashboardOptions {
  const { min = 0, max = 100, unit = '', showNeedle = true, divisions = 5 } = options;
  if (![min, max, value].every(Number.isFinite) || min >= max || value < min || value > max)
    throw new RangeError('Supply a finite value within the gauge range.');
  if (!Number.isInteger(divisions) || divisions < 1) throw new RangeError('Use a positive whole number of divisions.');
  return theme => {
    const p = presentationOf(theme.metrics);
    const metrics = theme.metrics ?? defaultChartMetrics;
    return {
      aria: { enabled: true },
      tooltip: { trigger: 'item', confine: true, valueFormatter: (reading, _, digits) => dashboardValue(reading, digits) + unit },
      series: [{ type: 'gauge', name, min, max, splitNumber: divisions, radius: percentage(p.gaugeRadius), center: ['50%', percentage(p.gaugeCenterY)],
        data: [{ name, value }],
        axisLine: { roundCap: true, lineStyle: { width: p.gaugeTrackWidth, color: [[1, theme.grid]] } },
        progress: { show: true, roundCap: true, width: p.gaugeTrackWidth, itemStyle: { color: theme.accent } },
        pointer: { show: showNeedle, width: p.gaugeNeedleWidth, length: percentage(p.gaugeNeedleLength), itemStyle: { color: theme.accent } },
        splitLine: { distance: metrics.axisLabelGap, lineStyle: { color: theme.border, width: metrics.axisStrokeWidth } },
        axisTick: { show: false },
        axisLabel: { color: theme.muted, distance: metrics.axisLabelGap, fontSize: theme.fontSize },
        title: { color: theme.muted, fontSize: theme.fontSize, offsetCenter: [0, percentage(p.gaugeTitleOffset)] },
        detail: { color: theme.text, fontSize: theme.fontSize * p.gaugeValueScale, offsetCenter: [0, percentage(p.gaugeValueOffset)], valueAnimation: p.animationUpdateDuration > 0, formatter: (reading, digits) => dashboardValue(reading, digits) + unit },
      }],
    };
  };
}
