/** Re-exports theme through a single module for consumers. */

export {
  resolveChartStyle as resolveDashboardStyle, chartStyleKeys as dashboardStyleKeys,
  seriesColors as dashboardColors, type ChartStyle as DashboardStyle,
} from '@fae-suite/charts-core';
export { dashboardTheme } from './theme.js';
