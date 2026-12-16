/** Checks that dashboard transition retargets named slices from their displayed values without mutating input. */

import { expect, it } from 'vitest';
import { categoryChart, pieChart } from '@fae-suite/charts-cartesian/dashboard';
import { dashboardTransition, denseSeries } from '../src/dashboard/transition.js';
import { datum, type DashboardOption } from '../src/dashboard/model.js';

function layers({ series }: DashboardOption) {
  return Array.isArray(series) ? series : [series!];
}

it('retargets named slices from their displayed values without mutating input', () => {
  const slices = (a: number, b: number) => layers(pieChart('Share', [{ name: 'A', value: a }, { name: 'B', value: b }]));
  const start = slices(20, 80), end = slices(80, 20);
  end[0]!.data!.reverse();
  const mid = dashboardTransition(start, end)!(.25);
  const next = dashboardTransition(mid, start)!(.5);
  const values = (items: typeof start) => items[0]!.data!.map(row => datum(row).value);
  expect(values(mid)).toEqual([65, 35]);
  expect(values(next)).toEqual([27.5, 72.5]);
  expect(values(start)).toEqual([20, 80]);
  expect(values(end)).toEqual([20, 80]);
});

it('matches category keys, keeps gaps and skips unchanged updates', () => {
  const bars = (keys: string[], values: (number | null)[]) => layers(categoryChart(keys, [{ name: 'Counts', values }]));
  const start = bars(['A', 'B'], [2, 4]);
  const end = bars(['B', 'A'], [10, null]);
  expect(dashboardTransition(start, start)).toBeUndefined();
  const rows = dashboardTransition(start, end)!(.5)[0]!.data!;
  expect(datum(rows[0]!).value).toEqual(['B', 7, 7]);
  expect(datum(rows[1]!).value).toEqual(['A', '-', '-']);
  expect(denseSeries([{ data: [{ children: Array(600).fill({ value: 1 }) }] }])).toBe(true);
});
