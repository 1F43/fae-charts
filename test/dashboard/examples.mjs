/** Supplies examples for tests that share this fixture. */

import {
  categoryChart, histogramChart, intervalChart, rangeBandChart, pieChart, bubbleChart,
  boxPlotChart, waterfallChart, baselineChart, polarAreaChart, radarChart,
} from '@fae-suite/charts-cartesian/dashboard/options';

const labels = ['North', 'West', 'South', 'East'];
const intervals = labels.map((label, i) => ({ label, low: [4, 8, 5, 3][i], high: [11, 16, 10, 14][i] }));
const part = ['Equities', 'Bonds', 'Cash', 'Other'].map((name, i) => ({ name, value: [48, 27, 16, 9][i] }));
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const desks = (t = 0) => [{ name: 'Rates', values: [18, 26 + t, 22, 31, 23] }, { name: 'Credit', values: [12, 16, 18, 13, 17] }];
const band = (t = 0) => Array.from({ length: 48 }, (_, i) => {
  const low = 3 * Math.sin(i / 7 + t / 12) - i / 16;
  return { x: i, range: [low, low + 5 + Math.cos(i / 5)] };
});
const polar = () => part.map((s, i) => ({ ...s, value: [12, 18, 16, 9][i] }));

export const examples = [
  ['Grouped bars', t => categoryChart(days, desks(t), { horizontal: true })],
  ['Stacked columns', t => categoryChart(days, desks(t), { stacking: 'total' })],
  ['100% stacked area', t => categoryChart(days, desks(t), { kind: 'area', stacking: 'percent' })],
  ['Step area', t => categoryChart(days, desks(t).slice(0, 1), { kind: 'area', step: 'end' })],
  ['Interval histogram', t => histogramChart('Frequency', [
    { lower: 0, upper: 1, value: 3 }, { lower: 1, upper: 2, value: 7 + t / 10 },
    { lower: 2, upper: 4, value: 14 }, { lower: 4, upper: 7, value: 10 }, { lower: 7, upper: 10, value: 4 },
  ])],
  ['Range band', t => rangeBandChart('Forecast interval', band(t))],
  ['Floating bars', t => intervalChart('Daily range', intervals.map(row => ({ ...row, high: row.high + t / 5 })), 'floatingBar')],
  ['Error bars', t => intervalChart('Confidence interval', intervals.map(row => ({ ...row, high: row.high + t / 5 })), 'errorBar')],
  ['Pie', t => pieChart('Allocation', part.map((p, i) => ({ ...p, value: p.value + (i ? 0 : t) })))],
  ['Doughnut', t => pieChart('Allocation', part.map((p, i) => ({ ...p, value: p.value + (i ? 0 : t) })), { doughnut: true })],
  ['Bubble', t => bubbleChart('Markets', Array.from({ length: 25 }, (_, i) => ({
    x: i + 1, y: Math.sin(i * 2.4) * 6 + i / 6, size: 2 + (i * 7 + t) % 20,
  })), { maxRadius: 13, maxSize: 22 })],
  ['Box plot', t => boxPlotChart('Distribution', labels.map((label, i) => ({
    label, values: [1 + i, 4 + i, 6 + i, 9 + i, 12 + i + t / 4], outliers: [15 + i + t / 4],
  })))],
  ['Waterfall', (t, style) => waterfallChart('P&L', [
    { label: 'Open', change: 12 }, { label: 'Carry', change: 5 + t / 8 },
    { label: 'Costs', change: -10 }, { label: 'FX', change: -11 }, { label: 'Close', total: true },
  ], { positiveColor: style.positive, negativeColor: style.negative, totalColor: style.accent })],
  ['Two-color baseline', (t, style) => baselineChart('Return', band(t).map(({ x, range }) => [x, range[0]]), 0,
    { above: style.positive, below: style.negative })],
  ['Radar', t => radarChart(['Growth', 'Quality', 'Value', 'Yield', 'Stability'].map(name => ({ name, max: 10 })),
    [{ name: 'Portfolio', values: [7, 8, 4, 6 + t / 8, 8] }, { name: 'Index', values: [5, 6, 7, 4, 5] }])],
  ['Polar area', t => polarAreaChart('Activity', polar().map((p, i) => ({ ...p, value: p.value + (i ? 0 : t / 8) })))],
];
