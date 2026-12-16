/** Checks that cartesian correctness reduces straight runs while preserving turns, gap boundaries, and full-detail strokes. */

import type { CartesianChartOptions,CartesianLineSeries,CartesianPoint } from '@fae-suite/charts-cartesian';
import { CartesianChartModel,CartesianChartRenderer,normalizeCartesianSeries } from '@fae-suite/charts-cartesian';
import type { RenderContext } from '@fae-suite/charts-core';
import { NumericScale } from '@fae-suite/charts-core';
import { afterEach,describe,expect,it,vi } from 'vitest';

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

function options(data: readonly CartesianPoint[], extra: Partial<CartesianLineSeries> = {}): CartesianChartOptions {
  return {
    showAxes: false,
    xAxis: { min: 0, max: 4 },
    yAxis: { min: -10, max: 10 },
    series: [{ id: 'values', name: 'Values', color: '#123456', data, ...extra }],
  };
}

function lines(ctx: RenderContext): Array<Array<{ x: number; y: number }>> {
  return vi
    .mocked(ctx.drawPath)
    .mock.calls.filter((call) => call[1]?.strokeColor)
    .map((call) => call[0]);
}

describe('Cartesian numerical and viewport regressions', () => {
  it('reduces straight runs while preserving turns, gap boundaries, and full-detail strokes', () => {
    const data = Array.from({ length: 2048 }, (_, x) => ({ x, y: x % 64 }));
    data[1024].y = NaN;
    function render(extra: Partial<CartesianLineSeries>) {
      const opts = options(data, { interpolation: 'linear', ...extra });
      opts.xAxis = { min: 0, max: 2047 };
      opts.yAxis = { min: 0, max: 63 };
      const model = new CartesianChartModel(opts);
      const ctx = context();
      model.renderBase(ctx, 512, 180);
      return lines(ctx);
    }
    const exact = render({ detail: 'exact' });
    const reduced = render({});
    expect(reduced).toHaveLength(2);
    for (const [i, path] of exact.entries()) {
      const turns = path.filter((p, j) => j === 0 || j === path.length - 1 || p.y === 0 || p.y === 180);
      expect(reduced[i]).toEqual(turns);
    }
    expect(exact.flat()).toHaveLength(2047);
    expect(render({ lineDash: [4, 2] })).toEqual(exact);
  });

  it('reads in-place data changes when setOptions also changes locale', () => {
    const data = [
      { x: 0, y: 1 },
      { x: 4, y: 2 },
    ];
    const initial = options(data);
    const model = new CartesianChartModel(initial),
      ctx = context();
    model.renderBase(ctx, 400, 200);
    data[1].y = 5;
    model.setOptions({ ...initial, locale: 'de-DE' });
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[1][1].y).toBe(50);
  });

  it('uses an explicit revision as the data cache contract across locale changes', () => {
    const data = [
      { x: 0, y: 1 },
      { x: 4, y: 2 },
    ];
    const initial = options(data, { dataRevision: 1 });
    const model = new CartesianChartModel(initial),
      ctx = context();
    model.renderBase(ctx, 400, 200);
    data[1].y = 5;
    model.setOptions({ ...initial, locale: 'de-DE' });
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[1][1].y).toBe(80);
    model.setOptions({
      ...initial,
      locale: 'en-US',
      series: initial.series.map((series) => ({ ...series, dataRevision: 2 })),
    });
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[2][1].y).toBe(50);
  });
  it('retains other series geometry when one revision changes under fixed axes', () => {
    const opts = options(
      [
        { x: 0, y: 1 },
        { x: 4, y: 2 },
      ],
      { dataRevision: 0 },
    );
    opts.series.push({
      id: 'second',
      name: 'Second',
      color: 'blue',
      dataRevision: 0,
      data: [
        { x: 0, y: 2 },
        { x: 4, y: 3 },
      ],
    });
    const model = new CartesianChartModel(opts),
      ctx = context();
    model.renderBase(ctx, 400, 200);
    opts.series[0].dataRevision = 1;
    model.setOptions(opts);
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[2]).not.toBe(lines(ctx)[0]);
    expect(lines(ctx)[3]).toBe(lines(ctx)[1]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('continues accepting the original normalized-series shape in the public renderer', () => {
    const ctx = context();
    const opts = options([]);
    const direct = {
      id: 'direct',
      name: 'Direct',
      color: 'blue',
      xValues: new Float64Array([0, 4]),
      yValues: new Float64Array([1, 2]),
    };
    const renderer = new CartesianChartRenderer(opts, [direct]);
    renderer.renderBase(ctx, 400, 200);
    expect(lines(ctx)[0][0].y).toBeCloseTo(90);
    expect(lines(ctx)[0][1]).toEqual({ x: 400, y: 80 });
    direct.yValues[1] = 5;
    renderer.setOptions(opts, [direct]);
    renderer.renderBase(ctx, 400, 200);
    expect(lines(ctx)[1][1].y).toBe(50);
  });

  it('preserves ordered gap samples while discarding unpositionable X values', () => {
    const data = [
      { x: 3, y: 3 },
      { x: 1, y: NaN },
      { x: NaN, y: 10 },
      { x: 2, y: Infinity },
      { x: 0, y: 1 },
    ];
    const [series] = normalizeCartesianSeries(options(data).series);
    expect([...series.xValues]).toEqual([0, 1, 2, 3]);
    expect([...series.yValues]).toEqual([1, NaN, NaN, 3]);
    expect(data[0].x).toBe(3);
  });

  it('splits line and area geometry at missing values by default', () => {
    const model = new CartesianChartModel(
      options(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
          { x: 2, y: NaN },
          { x: 3, y: 3 },
          { x: 4, y: 4 },
        ],
        { area: { fill: '#abcdef' } },
      ),
    );
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx).map((segment) => segment.map((point) => point.x))).toEqual([
      [0, 100],
      [300, 400],
    ]);
    const areas = vi.mocked(ctx.drawPath).mock.calls.filter((call) => call[1]?.fillColor);
    expect(areas).toHaveLength(2);
  });

  it('can explicitly connect gaps for applications that want the previous continuous behavior', () => {
    const model = new CartesianChartModel(
      options(
        [
          { x: 0, y: 1 },
          { x: 1, y: 2 },
          { x: 2, y: NaN },
          { x: 3, y: 3 },
          { x: 4, y: 4 },
        ],
        { connectGaps: true, interpolation: 'linear' },
      ),
    );
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)).toHaveLength(1);
    expect(lines(ctx)[0]).toHaveLength(4);
  });

  it('preserves gaps and both extrema when dense lines are reduced', () => {
    const data = Array.from({ length: 10_001 }, (_, x) => ({ x, y: x === 5000 ? NaN : 0 }));
    data[201].y = -9;
    data[202].y = 9;
    const opts = options(data);
    opts.xAxis = { min: 0, max: 10_000 };
    const model = new CartesianChartModel(opts);
    const ctx = context();
    model.renderBase(ctx, 100, 200);
    const paths = lines(ctx);
    expect(paths).toHaveLength(2);
    expect(paths[0].at(-1)!.x).toBeLessThan(50);
    expect(paths[1][0].x).toBeGreaterThan(50);
    expect(paths[0].some((point) => point.y === 190)).toBe(true);
    expect(paths[0].some((point) => point.y === 10)).toBe(true);
    expect(paths.flat().length).toBeLessThan(450);
  });

  it('breaks on nonpositive log values rather than joining across them', () => {
    const opts = options([
      { x: 0, y: 1 },
      { x: 1, y: 10 },
      { x: 2, y: 0 },
      { x: 3, y: 10 },
      { x: 4, y: 100 },
    ]);
    opts.yAxis = { type: 'log', min: 1, max: 100 };
    const ctx = context();
    new CartesianChartModel(opts).renderBase(ctx, 400, 200);
    expect(lines(ctx)).toHaveLength(2);
  });

  it('prepares only a narrow visible interval from a million-point history', () => {
    const data = Array.from({ length: 1_000_000 }, (_, x) => ({ x, y: Math.sin(x) }));
    const opts = options(data, { interpolation: 'linear', points: { visible: true } });
    opts.xAxis = { min: 500_000, max: 500_100 };
    const model = new CartesianChartModel(opts);
    const project = vi.spyOn(NumericScale.prototype, 'toPixel');
    const ctx = context();
    model.renderBase(ctx, 1000, 600);
    expect(lines(ctx)[0].length).toBeLessThanOrEqual(105);
    expect(ctx.drawCircle).toHaveBeenCalledTimes(101);
    expect(project.mock.calls.length).toBeLessThan(500);
  });

  it('keeps crossing boundary segments when no sample center is in the viewport', () => {
    const opts = options([
      { x: 0, y: -5 },
      { x: 100, y: 5 },
    ]);
    opts.xAxis = { min: 40, max: 60 };
    const ctx = context();
    new CartesianChartModel(opts).renderBase(ctx, 400, 200);
    expect(lines(ctx)).toHaveLength(1);
    expect(lines(ctx)[0][0].x).toBeLessThan(0);
    expect(lines(ctx)[0][1].x).toBeGreaterThan(400);
  });

  it('culls offscreen bars while preserving the global minimum-interval width', () => {
    const data = Array.from({ length: 100_000 }, (_, x) => ({ x, y: 5 }));
    data[1].x = 0.01;
    const opts = options(data, { type: 'bar' });
    opts.xAxis = { min: 50_000, max: 50_010 };
    const ctx = context();
    const model = new CartesianChartModel(opts);
    const project = vi.spyOn(NumericScale.prototype, 'toPixel');
    model.renderBase(ctx, 1000, 600);
    const bars = vi.mocked(ctx.drawRoundedRect).mock.calls;
    expect(bars).toHaveLength(11);
    expect(bars.every((bar) => bar[2] === 1)).toBe(true);
    expect(project.mock.calls.length).toBeLessThan(100);
  });

  it('uses each series own axis type for gap validation', () => {
    const opts = options(
      [
        { x: 0, y: -2 },
        { x: 1, y: -1 },
        { x: 2, y: 0 },
        { x: 3, y: 1 },
        { x: 4, y: 2 },
      ],
      { yAxis: 'right', points: { visible: true } },
    );
    opts.yAxis = { type: 'log', min: 1, max: 100 };
    opts.yAxisRight = { type: 'linear', min: -2, max: 2 };
    const ctx = context();
    new CartesianChartModel(opts).renderBase(ctx, 400, 200);
    expect(lines(ctx)[0]).toHaveLength(5);
    expect(ctx.drawCircle).toHaveBeenCalledTimes(5);
  });

  it('anchors relative gradients to the complete series bounds after culling', () => {
    const opts = options(
      Array.from({ length: 101 }, (_, x) => ({ x, y: x === 0 ? 9 : 2 })),
      {
        area: {
          baseline: 0,
          fill: {
            kind: 'linear-gradient',
            x0: 0,
            y0: 0,
            x1: 0,
            y1: 1,
            stops: [
              { offset: 0, color: 'blue' },
              { offset: 1, color: 'white' },
            ],
          },
        },
      },
    );
    opts.xAxis = { min: 40, max: 50 };
    opts.yAxis = { min: 0, max: 10 };
    const ctx = context();
    new CartesianChartModel(opts).renderBase(ctx, 400, 200);
    const area = vi.mocked(ctx.drawPath).mock.calls.find((call) => call[1]?.fillColor)!;
    expect(area[0].length).toBeLessThan(20);
    expect(area[1]?.fillColor).toMatchObject({ coordinates: 'absolute', x0: -1600, y0: 20, y1: 200 });
  });

  it.each(['legacy', 'style'] as const)('culls %s dashed strokes while retaining the phase of their leading path', (mode) => {
    const opts = options(Array.from({ length: 101 }, (_, x) => ({ x, y: Math.sin(x) })), { interpolation: 'linear' });
    opts.xAxis = { min: 40, max: 50 };
    const model = new CartesianChartModel(opts);
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[0].length).toBeLessThan(20);
    model.updateSeriesOptions('values', mode === 'legacy' ? { lineDash: [4, 2] } : { lineStyle: 'dash' });
    model.renderBase(ctx, 400, 200);
    const cropped = lines(ctx)[1];
    expect(cropped.length).toBeLessThan(20);
    const firstIndex = Math.round(cropped[0].x / 40 + 40);
    let expectedPhase = 0;
    for (let i = 1; i <= firstIndex; i++) expectedPhase += Math.hypot(40, (Math.sin(i) - Math.sin(i - 1)) * 10);
    const dashed = vi.mocked(ctx.drawPath).mock.calls.find((call) => call[1]?.dash?.length || call[1]?.lineStyle === 'dash');
    expect(dashed?.[1]?.dashOffset).toBeCloseTo(expectedPhase);
  });

  it('refreshes in-place data changes for existing unversioned setOptions callers', () => {
    const data = [
      { x: 0, y: 1 },
      { x: 4, y: 2 },
    ];
    const opts = options(data);
    const model = new CartesianChartModel(opts);
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    data[1].y = 8;
    model.setOptions(opts);
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[1][1].y).toBeCloseTo(20);
  });

  it('reuses only explicitly versioned data and notices a changed revision on the same options object', () => {
    let reads = 0;
    let value = 2;
    const data = [
      { x: 0, y: 1 },
      {
        x: 4,
        get y() {
          reads += 1;
          return value;
        },
      },
    ];
    const opts = options(data, { dataRevision: 0, lineWidth: 4 });
    const model = new CartesianChartModel(opts);
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    const before = reads;
    opts.series[0].color = '#abcdef';
    model.setOptions(opts);
    model.renderBase(ctx, 400, 200);
    expect(reads).toBe(before);
    expect(lines(ctx)[1]).toBe(lines(ctx)[0]);
    value = 8;
    opts.series[0].dataRevision = 1;
    model.setOptions(opts);
    model.renderBase(ctx, 400, 200);
    expect(reads).toBeGreaterThan(before);
    expect(lines(ctx)[2][1].y).toBeCloseTo(20);
  });

  it('does not retain removed styling in the versioned-data cache', () => {
    const data = [
      { x: 0, y: 1 },
      { x: 4, y: 2 },
    ];
    const model = new CartesianChartModel(options(data, { dataRevision: 1, lineWidth: 7, points: { visible: true } }));
    const ctx = context();
    model.setOptions(options(data, { dataRevision: 1 }));
    model.renderBase(ctx, 400, 200);
    expect(vi.mocked(ctx.drawPath).mock.calls[0][1]?.strokeWidth).toBe(2);
    expect(ctx.drawCircle).not.toHaveBeenCalled();
  });

  it('updates presentation without reading data and keeps geometry for paint-only changes', () => {
    let reads = 0;
    const opts = options([
      { x: 0, y: 1 },
      {
        x: 4,
        get y() {
          reads += 1;
          return 2;
        },
      },
    ]);
    const model = new CartesianChartModel(opts);
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    const before = reads;
    model.updateOptions({ style: { backgroundColor: '#fafafa' } });
    model.updateSeriesOptions('values', { color: '#ff0000' });
    model.renderBase(ctx, 400, 200);
    expect(reads).toBe(before);
    expect(lines(ctx)[1]).toBe(lines(ctx)[0]);
    expect(vi.mocked(ctx.drawPath).mock.calls.at(-1)![1]?.strokeColor).toBe('#ff0000');
    model.updateOptions({ yAxis: { min: 0, max: 4 } });
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)[2]).not.toBe(lines(ctx)[1]);
    expect(lines(ctx)[2][1].y).toBe(100);
    expect(reads).toBe(before);
  });

  it('rejects duplicate IDs before replacing a usable chart snapshot', () => {
    const opts = options([
      { x: 0, y: 1 },
      { x: 4, y: 2 },
    ]);
    const model = new CartesianChartModel(opts);
    const ctx = context();
    expect(() => model.setOptions({ ...opts, series: [opts.series[0], opts.series[0]] })).toThrow('unique');
    model.renderBase(ctx, 400, 200);
    expect(lines(ctx)).toHaveLength(1);
    expect(lines(ctx)[0]).toHaveLength(2);
  });
});
