/** Checks that viewport loading reports changed category identities even when window lengths stay the same. */

import { describe, expect, it, vi } from 'vitest';
import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import { HeatmapChartModel } from '@fae-suite/charts-cartesian/heatmap';
import { SpatialChartModel } from '@fae-suite/charts-spatial';
import type { SpatialChartStyle } from '@fae-suite/charts-spatial';
import type { RenderContext } from '@fae-suite/charts-core/rendering';
import { connectRegionLoader } from '@fae-suite/charts-core';

const context = () => new Proxy({
  measureText: (text: string) => text.length * 6, getFont: () => 'font',
}, { get: (object, key) => object[key as keyof typeof object] ?? (() => undefined) }) as unknown as RenderContext;

describe('chart viewport loading', () => {
  it('reports numeric pan/zoom domains but does not re-publish unchanged paints', async () => {
    const model = new CartesianChartModel({ series: [], xAxis: { min: 0, max: 100 }, yAxis: { min: 0, max: 100 } });
    const setViewport = vi.fn();
    const detach = connectRegionLoader(model, { setViewport });
    const ctx = context();
    model.renderBase(ctx, 500, 300); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(1);
    model.renderBase(ctx, 500, 300); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(1);
    model.panHorizontal(50); model.panVertical(20); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(2);
    expect(setViewport.mock.calls[1][0].x).not.toEqual({ min: 0, max: 100 });
    model.zoomHorizontalAt(200, 1); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(3);
    detach(); model.panHorizontal(10); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(3);
  });
  it('reports changed category identities even when window lengths stay the same', async () => {
    const options = { xAxis: { categories: ['A', 'B'] }, yAxis: { categories: ['one'] }, cells: [], colorScale: { min: 0, max: 10, colors: ['black', 'white'] } };
    const model = new HeatmapChartModel(options);
    const setViewport = vi.fn();
    const detach = connectRegionLoader(model, { setViewport });
    model.setOptions({ ...options, xAxis: { categories: ['B', 'C'] } }); await Promise.resolve();
    expect(setViewport.mock.calls.at(-1)?.[0].x).toEqual(['B', 'C']);
    expect(setViewport).toHaveBeenCalledTimes(2);
    model.setOptions({ ...options, xAxis: { categories: ['B', 'C'] } }); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(2);
    detach();
  });
  it('reports camera changes for spatial tile selection without changing axis bounds', async () => {
    const model = new SpatialChartModel({ series: [], style: {} as SpatialChartStyle });
    const setViewport = vi.fn();
    const detach = connectRegionLoader(model, { setViewport });
    const before = model.getViewport();
    model.orbit(20, 10); await Promise.resolve();
    expect(setViewport).toHaveBeenCalledTimes(2);
    expect(model.getViewport().x).toEqual(before.x);
    expect(model.getViewport().matrix).not.toEqual(before.matrix);
    detach();
  });
});
