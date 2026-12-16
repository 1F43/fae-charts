/** Re-exports model and surface through a single module for consumers. */

export { mountDashboardChart as createDashboardChart } from './mount.js';
export * from './mount.js';
export * from './options.js';
export type { DashboardOption, Series as DashboardSeries } from './model.js';
export type { DashboardSurface } from './surface.js';
