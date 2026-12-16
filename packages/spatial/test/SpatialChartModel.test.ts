/** Checks that spatial chart model keeps the previous data, projection and camera after rejecting a replacement. */

import type { SpatialChartOptions } from '@fae-suite/charts-spatial';
import { SpatialChartModel, surfaceSeries, volumeSeries, columnSeries, isosurfaceSeries, vectorFieldSeries } from '@fae-suite/charts-spatial';
import type { RenderContext } from '@fae-suite/charts-core';
import { describe,expect,it,vi } from 'vitest';

function context(): RenderContext {
  return {
    drawImage: vi.fn(),
    drawRoundedRect: vi.fn(),
    drawRect: vi.fn(),
    drawLine: vi.fn(),
    drawText: vi.fn(),
    drawCircle: vi.fn(),
    drawArc: vi.fn(),
    drawPath: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clipRect: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    clear: vi.fn(),
    getFont: vi.fn(),
    measureText: vi.fn(() => 20),
    invalidateColorCache: vi.fn(),
  };
}

function options(): SpatialChartOptions {
  return {
    xAxis: { title: 'Moneyness' },
    yAxis: { title: 'Days' },
    zAxis: { title: 'IV' },
    series: [
      {
        id: 'surface',
        name: 'Surface',
        type: 'scatter',
        pointSize: 7,
        data: [
          { x: 90, y: 7, z: 40, data: 'first' },
          { x: 100, y: 30, z: 35, data: 'second' },
          { x: 110, y: 90, z: 45, data: 'third' },
        ],
      },
    ],
    style: {
      backgroundColor: 'var(--chart-background)',
      gridColor: 'var(--chart-grid)',
      axisColor: 'var(--chart-border)',
      textColor: 'var(--chart-text)',
      textMutedColor: 'var(--chart-text-muted)',
      pointColors: ['var(--chart-accent)'],
      hoverColor: 'var(--chart-selection)',
      fontSize: 11,
    },
  };
}

describe('SpatialChartModel', () => {
  it('keeps the previous data, projection and camera after rejecting a replacement', () => {
    const initial = options();
    const model = new SpatialChartModel(initial);
    model.updateProjection(400, 300);
    const positions = model.getPositions().slice();
    const camera = model.getCamera();
    const revision = model.getRevision();
    expect(() => model.setOptions({ ...initial, camera: { distance: 8 }, series: [{
      id: 'invalid', name: 'Invalid', type: 'bubble', data: [{ x: 1, y: 2, z: 3, magnitude: -1 }],
    }] })).toThrow(RangeError);
    expect(model.getRevision()).toBe(revision);
    expect(model.getCamera()).toEqual(camera);
    expect(model.getPoints()).toEqual(initial.series[0]!.data);
    expect(model.getPositions()).toEqual(positions);
    model.setTheme(initial.style);
    expect(model.getPositions()).toEqual(positions);
  });

  const grid = { x: [0, 1], y: [0, 1], z: [0, 1], values: new Float32Array([0, 1, 0, 1, 0, 1, 0, 1]) };

  it('extracts the plane of a linear scalar field with shared, indexed vertices', () => {
    const mesh = isosurfaceSeries('iso', 'Level', grid, 0.25);
    expect(mesh.triangles.length).toBe(24);
    expect(mesh.data.length).toBe(9);
    expect(mesh.data.every(p => p.x === 0.25 && p.intensity === 0.25)).toBe(true);
    expect(isosurfaceSeries('iso', 'Empty', grid, 2).triangles).toHaveLength(0);
    expect(() => volumeSeries('v', 'Grid', { ...grid, x: [0, 0] })).toThrow(RangeError);
    expect(() => volumeSeries('v', 'Grid', { ...grid, x: Array<number>(2) })).toThrow(RangeError);
    expect(() => volumeSeries('v', 'Grid', { ...grid, values: [0] })).toThrow(RangeError);
    expect(() => volumeSeries('v', 'Grid', { ...grid, values: [...grid.values.slice(1), NaN] })).toThrow(RangeError);
  });

  it('filters volume samples while retaining the original domain and per-sample intensity', () => {
    const volume = volumeSeries('density', 'Density', grid, { threshold: 0.5 });
    const model = new SpatialChartModel({ ...options(), series: [volume] });
    const target = context();
    model.renderBase2D(target, 600, 400);
    expect(target.drawCircle).toHaveBeenCalledTimes(4);
    expect(model.getPoints().every(p => p.intensity === 1 && p.x === 1)).toBe(true);
    expect(model.getViewport().x.min).toBeLessThanOrEqual(0);
  });

  it('passes a regular field to the GPU and keeps the software fallback for irregular axes', () => {
    const volume = volumeSeries('v', 'Density', grid, { raySteps: 72 });
    const model = new SpatialChartModel({ ...options(), series: [volume] });
    const drawVolume = vi.fn(() => true);
    const target = { ...context(), drawVolume };
    model.renderBase2D(target, 600, 400);
    expect(drawVolume).toHaveBeenCalledWith(expect.objectContaining({ dimensions: [2, 2, 2], samples: 72 }));
    expect(target.drawCircle).not.toHaveBeenCalled();
    expect(model.getVolumeBackend()).toBe('gpu');
    model.orbit(25, 0);
    model.renderBase2D(target, 600, 400);
    const irregular = volumeSeries('v', 'Density', { ...grid, x: [0, 1, 3], values: new Float32Array(12).fill(1) });
    model.setOptions({ ...options(), series: [irregular] });
    model.renderBase2D(target, 600, 400);
    expect(drawVolume).toHaveBeenCalledTimes(2);
    expect(model.getVolumeBackend()).toBe('voxels');
    expect(target.drawCircle).toHaveBeenCalled();
  });

  it('projects column bodies and vector arrowheads through the shared camera', () => {
    const column = columnSeries('c', 'Column', [{ x: 1, y: 2, z: -4 }], { baseline: 2 });
    const model = new SpatialChartModel({ ...options(), series: [column] });
    const target = context();
    model.renderBase2D(target, 600, 400);
    expect(target.drawPath).toHaveBeenCalledTimes(6);
    const vector = vectorFieldSeries('v', 'Vector', [{ x: 0, y: 0, z: 0, vector: [1, 1, 1] }]);
    model.setOptions({ ...options(), series: [vector] });
    const arrows = context();
    model.renderBase2D(arrows, 600, 400);
    const tip = vi.mocked(arrows.drawPath).mock.calls[0]![0][0]!;
    expect(model.setPointer(tip.x, tip.y)).toBe(true);
    expect(model.getTooltipDatumSnapshot()?.data).toMatchObject({ seriesId: 'v' });
    const matrix = model.getViewport().matrix;
    model.orbit(30, 10);
    expect(model.getViewport().matrix).not.toEqual(matrix);
  });

  it('keeps crossing ridges and lines when zoom moves their endpoints off screen', () => {
    const data = [-1, 1].flatMap(y => [-1, 1].map(x => ({ x, y, z: x / 2 })));
    const model = new SpatialChartModel({ ...options(), camera: { azimuth: 0, elevation: 0, distance: 5 },
      xAxis: { min: -1, max: 1 }, yAxis: { min: -1, max: 1 }, zAxis: { min: -1, max: 1 },
      series: [
        { type: 'waterfall', id: 'w', name: 'Spectrum', columns: 2, data },
        { type: 'line', id: 'l', name: 'Trace', data: data.slice(2) },
      ] });
    model.zoom(-1200);
    const target = context();
    model.renderBase2D(target, 320, 320);
    const calls = vi.mocked(target.drawPath).mock.calls;
    expect(calls).toHaveLength(5);
    expect(calls.some(([path]) => path[0]!.x < 0 && path.at(-1)!.x > 320)).toBe(true);
  });

  it('keeps holes in surface grids and paints triangles without scatter markers', () => {
    const series = surfaceSeries('terrain', 'Terrain', { x: [0, 1, 2], y: [0, 1], z: [[null, 2, 3], [1, 4, 5]] });
    const model = new SpatialChartModel({ ...options(), camera: { distance: 5 }, series: [series] });
    const target = context();
    model.renderBase2D(target, 600, 400);
    expect(target.drawPath).toHaveBeenCalledTimes(3);
    expect(target.drawCircle).not.toHaveBeenCalled();
  });

  it('applies replacement camera options and preserves interactive orbit for unchanged camera props', () => {
    const initial = { ...options(), camera: { azimuth: 0.2, elevation: 0.4, distance: 3 } };
    const model = new SpatialChartModel(initial);
    model.updateProjection(800, 500);
    const before = model.getViewport().matrix;
    const next = { ...initial, camera: { ...initial.camera, azimuth: 1 } };
    model.setOptions(next);
    expect(model.getViewport().matrix).not.toEqual(before);
    const reference = new SpatialChartModel(next);
    reference.updateProjection(800, 500);
    expect(model.getViewport().matrix).toEqual(reference.getViewport().matrix);
    model.orbit(20, -10);
    model.zoom(-50);
    const interactive = model.getViewport().matrix;
    model.setOptions({ ...next, camera: { ...next.camera }, series: [...next.series] });
    expect(model.getViewport().matrix).toEqual(interactive);
    model.setOptions({ ...next, camera: { distance: 4 } });
    expect(model.getViewport().matrix).not.toEqual(interactive);
  });
  it('stores normalized positions in compact typed arrays and renders dashed grid separately', () => {
    const model = new SpatialChartModel(options());
    const target = context();
    model.renderGrid(target, 800, 500);

    expect(target.clear).toHaveBeenCalledWith('transparent');
    expect(model.getPositions()).toBeInstanceOf(Float32Array);
    expect(model.getPositions()).toHaveLength(9);
    expect(target.drawLine).toHaveBeenCalled();
    expect(target.drawText).toHaveBeenCalledWith(
      'Moneyness',
      expect.any(Number),
      expect.any(Number),
      expect.any(Object),
    );
  });

  it('keeps orbit/zoom projection and hover work out of the base point buffer', () => {
    const model = new SpatialChartModel(options());
    const positions = model.getPositions();
    model.updateProjection(800, 500);
    model.orbit(20, -10);
    model.zoom(-50);

    expect(model.getPositions()).toBe(positions);
    expect(model.setPointer(400, 250, 1_000)).toBe(true);
    expect(model.getTooltipDatumSnapshot()?.data).toEqual(expect.objectContaining({ seriesId: 'surface' }));
    const interaction = context();
    model.renderInteraction(interaction);
    expect(interaction.drawCircle).toHaveBeenCalledOnce();
  });

  it('keeps hidden scans out of the projection across a theme refresh', () => {
    const initial = options();
    const model = new SpatialChartModel(initial);
    model.setHiddenSeries(new Set(['surface']));
    model.setTheme({ ...initial.style });
    expect(model.getPoints()).toHaveLength(0);
    model.setHiddenSeries(new Set());
    expect(model.getPoints()).toHaveLength(3);
  });

  it('draws projected points through the Canvas2D fallback', () => {
    const model = new SpatialChartModel(options());
    const target = context();
    model.renderPoints2D(target, 800, 500);

    expect(target.clear).toHaveBeenCalledWith('transparent');
    expect(target.drawCircle).toHaveBeenCalledTimes(3);
  });

  it('renders one complete Canvas2D base plane for deterministic composition', () => {
    const model = new SpatialChartModel(options());
    const target = context();
    model.renderBase2D(target, 800, 500);

    expect(target.clear).toHaveBeenCalledTimes(1);
    expect(target.clear).toHaveBeenCalledWith('var(--chart-background)');
    expect(target.drawCircle).toHaveBeenCalledTimes(3);
    expect(target.drawLine).toHaveBeenCalled();
    expect(target.drawText).toHaveBeenCalled();
  });

  it('separates the three tick-label directions at their shared origin', () => {
    const configured = options();
    configured.xAxis = { ...configured.xAxis, min: 0, max: 100, targetTickCount: 3, format: (value) => `X:${value}` };
    configured.yAxis = { ...configured.yAxis, min: 0, max: 100, targetTickCount: 3, format: (value) => `Y:${value}` };
    configured.zAxis = { ...configured.zAxis, min: 0, max: 100, targetTickCount: 3, format: (value) => `Z:${value}` };
    const model = new SpatialChartModel(configured);
    const target = context();
    model.renderGrid(target, 800, 500);

    const calls = vi.mocked(target.drawText).mock.calls;
    const xTick = calls.find(([text]) => String(text).startsWith('X:'));
    const yTick = calls.find(([text]) => String(text).startsWith('Y:'));
    const zTick = calls.find(([text]) => String(text).startsWith('Z:'));
    expect(xTick?.[3]).toEqual(expect.objectContaining({ align: 'center', baseline: 'top' }));
    expect(yTick?.[3]).toEqual(expect.objectContaining({ align: 'right', baseline: 'top' }));
    expect(zTick?.[3]).toEqual(expect.objectContaining({ align: 'left', baseline: 'middle' }));
    const origins = [xTick, yTick, zTick].map((call) => ({ x: Number(call?.[1]), y: Number(call?.[2]) }));
    expect(new Set(origins.map((point) => `${point.x.toFixed(2)}:${point.y.toFixed(2)}`)).size).toBe(3);
  });
});
