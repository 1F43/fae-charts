/** Provides theme values for layer. */

import { defaultChartPresentation, type ChartPresentation } from '@fae-suite/charts-core';

const themeDefaults = Symbol('chartThemeDefaults');
type Defaults<T> = (p: ChartPresentation) => Partial<T>;

export function themedLayer<T extends object>(layer: T, defaults: Defaults<T>): T {
  const initial = defaults(defaultChartPresentation);
  return { ...layer, ...initial, [themeDefaults]: (current: T, p: ChartPresentation) => {
    const next = defaults(p);
    for (const key of Object.keys(initial) as (keyof T)[]) {
      if (current[key] !== initial[key]) delete next[key];
    }
    return next;
  } };
}

export function resolveLayer<T extends object>(layer: T, p: ChartPresentation): T {
  const defaults = (layer as T & { [themeDefaults]?: (current: T, p: ChartPresentation) => Partial<T> })[themeDefaults];
  return defaults ? { ...layer, ...defaults(layer, p) } : layer;
}
