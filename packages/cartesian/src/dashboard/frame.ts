/** Calculates plot and axis bounds shared by dashboard chart builders. */

import type { DashboardOption } from './model.js';

export function chartFrame(xAxis: DashboardOption['xAxis'], yAxis: DashboardOption['yAxis']): DashboardOption {
  return {
    aria: { enabled: true },
    grid: { outerBoundsMode: 'same' },
    tooltip: { trigger: 'item', confine: true }, legend: { type: 'scroll' },
    xAxis, yAxis,
  };
}
