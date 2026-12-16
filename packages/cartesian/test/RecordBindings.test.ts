/** Checks that record bindings updates heatmap and spatial record windows with bounded retention and explicit disposal. */

import { expect, it, vi } from 'vitest';
import { CartesianChartModel, type OhlcPoint } from '@fae-suite/charts-cartesian';
import { groupOhlc } from '@fae-suite/charts-cartesian/ohlc';
import { createContext } from './fixtures/cartesianModel';
import { DataWindow } from '@fae-suite/charts-core';
import { HeatmapChartModel } from '@fae-suite/charts-cartesian/heatmap';
import { SpatialChartModel } from '@fae-suite/charts-spatial';

it('updates heatmap and spatial record windows with bounded retention and explicit disposal', () => {
  const cells = new DataWindow<{ xIndex: number; yIndex: number; value: number }>(2);
  const points = new DataWindow<{ x: number; y: number; z: number }>(2);
  const heatmap = new HeatmapChartModel({ cells: [], xAxis: { categories: ['A', 'B'] }, yAxis: { categories: ['A'] }, colorScale: { min: 0, max: 10, colors: ['red', 'blue'] } });
  const spatial = new SpatialChartModel({ series: [{ id: 'a', name: 'A', type: 'scatter', data: [] }], style: { backgroundColor: 'white', gridColor: 'gray', axisColor: 'black', textColor: 'black', textMutedColor: 'gray', pointColors: ['red'], hoverColor: 'blue', fontSize: 12 } });
  const changed = vi.fn();
  heatmap.bindCells(cells, changed); spatial.bindSeries('a', points, changed);
  cells.batch(() => { cells.append({ xIndex: 0, yIndex: 0, value: 1 }); cells.append({ xIndex: 1, yIndex: 0, value: 2 }); });
  for (let i = 0; i < 10; i++) points.append({ x: i, y: i, z: i });
  expect((heatmap as any).data.values.length).toBe(2);
  expect(spatial.getPositions().length).toBe(6);
  const positions = spatial.getPositions(); spatial.updateOptions({ tooltip: false });
  expect(spatial.getPositions()).toBe(positions);
  heatmap.dispose(); spatial.dispose(); const count = changed.mock.calls.length;
  points.append({ x: 11, y: 11, z: 11 }); cells.updateLast({ xIndex: 1, yIndex: 0, value: 3 });
  expect(changed).toHaveBeenCalledTimes(count); expect(spatial.getPositions().length).toBe(0);
  cells.dispose(); points.dispose();
});

it('binds one OHLC series to a bounded live window and groups bars without losing the extremes', () => {
  const bars = new DataWindow<OhlcPoint>(2);
  const model = new CartesianChartModel({ series: [{ type: 'ohlc', id: 'p', name: 'P', data: [] }] });
  const release = model.bindOhlcSeries('p', bars);
  bars.append({ time: 100, open: 3, low: 1, high: 5, close: 4 });
  bars.append({ time: 200, open: 4, low: 2, high: 9, close: 7 });
  bars.updateLast({ time: 200, open: 4, low: 2, high: 11, close: 10 });
  model.renderBase(createContext(), 500, 300);
  expect(model.getVisibleDomains()?.y.max).toBeGreaterThanOrEqual(11);
  expect(groupOhlc(bars.getSnapshot().data, 1000)).toEqual([{ time: 0, open: 3, low: 1, high: 11, close: 10 }]);
  release();
  model.dispose();
  bars.dispose();
});
