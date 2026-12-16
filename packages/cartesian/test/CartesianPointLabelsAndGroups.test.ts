/** Checks that cartesian point labels and groups places labels around their anchor and hides later overlapping labels by default. */

import { describe, expect, it, vi } from 'vitest';
import type { RenderContext } from '@fae-suite/charts-core';
import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import type { CartesianChartOptions, CartesianLineSeries, CartesianTooltipDatum } from '@fae-suite/charts-cartesian';

function context(): RenderContext {
  return {
    drawImage: vi.fn(), drawRoundedRect: vi.fn(), drawRect: vi.fn(), drawLine: vi.fn(), drawText: vi.fn(),
    drawCircle: vi.fn(), drawArc: vi.fn(), drawPath: vi.fn(), save: vi.fn(), restore: vi.fn(), clipRect: vi.fn(),
    translate: vi.fn(), scale: vi.fn(), rotate: vi.fn(), clear: vi.fn(), getFont: vi.fn(),
    measureText: vi.fn((text: string) => text.length * 6), invalidateColorCache: vi.fn(),
  };
}

const base: CartesianChartOptions = {
  showAxes: false,
  tooltip: false,
  xAxis: { min: -0.5, max: 3.5 },
  yAxis: { min: 0, max: 10 },
  series: [],
};

function bars(id: string, extra: Partial<CartesianLineSeries> = {}): CartesianLineSeries {
  return {
    id, name: id, color: '#123456', type: 'bar', barGroup: 'g', barWidthRatio: 1,
    data: [0, 1, 2, 3].map((x) => ({ x, y: 5 })), ...extra,
  };
}

describe('Cartesian point labels', () => {
  it('places labels around their anchor and hides later overlapping labels by default', () => {
    const ctx = context();
    const model = new CartesianChartModel({
      ...base,
      yAxisRight: { min: 0, max: 100 },
      pointLabels: [
        { x: 0, y: 5, text: 'first' },
        { x: 0, y: 5, text: 'hidden' },
        { x: 0, y: 5, text: 'forced', overlap: 'allow', color: '#ff0000' },
        { x: 2, y: 50, text: 'right', yAxis: 'right', position: 'right', offset: 4 },
        { x: 3, y: 5, text: 'below', position: 'below' },
        { x: 9, y: 5, text: 'outside' },
      ],
    });
    model.renderBase(ctx, 400, 200);
    const calls = vi.mocked(ctx.drawText).mock.calls;
    expect(calls.map((call) => call[0])).toEqual(['first', 'forced', 'right', 'below']);
    expect(calls[0]).toEqual(['first', 50, 94, expect.objectContaining({ align: 'center', baseline: 'bottom' })]);
    expect(calls[1]?.[3]).toEqual(expect.objectContaining({ color: '#ff0000' }));
    expect(calls[2]).toEqual(['right', 254, 100, expect.objectContaining({ align: 'left', baseline: 'middle' })]);
    expect(calls[3]).toEqual(['below', 350, 106, expect.objectContaining({ align: 'center', baseline: 'top' })]);
  });

  it('skips labels that cannot be placed on a logarithmic axis', () => {
    const ctx = context();
    const model = new CartesianChartModel({
      ...base,
      yAxis: { type: 'log', min: 1, max: 100 },
      pointLabels: [{ x: 1, y: 0, text: 'zero' }, { x: 1, y: 10, text: 'ten' }],
    });
    model.renderBase(ctx, 400, 200);
    expect(vi.mocked(ctx.drawText).mock.calls.map((call) => call[0])).toEqual(['ten']);
  });
});

describe('Cartesian grouped bars', () => {
  const rects = (ctx: RenderContext) => vi.mocked(ctx.drawRoundedRect).mock.calls.map((call) => [call[0], call[2]]);

  it('splits the shared slot between visible members of a group', () => {
    const ctx = context();
    const model = new CartesianChartModel({ ...base, series: [bars('a'), bars('b')] });
    model.renderBase(ctx, 400, 200);
    expect(rects(ctx).slice(0, 4)).toEqual([[0, 50], [100, 50], [200, 50], [300, 50]]);
    expect(rects(ctx).slice(4)).toEqual([[50, 50], [150, 50], [250, 50], [350, 50]]);
    vi.mocked(ctx.drawRoundedRect).mockClear();
    model.setOptions({ ...base, series: [bars('a'), bars('b', { visible: false })] });
    model.renderBase(ctx, 400, 200);
    expect(rects(ctx)).toEqual([[0, 100], [100, 100], [200, 100], [300, 100]]);
  });

  it('uses the smallest x gap across the group for the slot', () => {
    const ctx = context();
    const model = new CartesianChartModel({
      ...base,
      series: [bars('a', { data: [{ x: 0, y: 5 }, { x: 2, y: 5 }] }), bars('b', { data: [{ x: 1, y: 5 }, { x: 3, y: 5 }] })],
    });
    model.renderBase(ctx, 400, 200);
    expect(rects(ctx).map(([, width]) => width)).toEqual([50, 50, 50, 50]);
  });

  it('hit tests offset bars in nearest mode and reports the true x', () => {
    const model = new CartesianChartModel({ ...base, interaction: { mode: 'nearest' }, series: [bars('a'), bars('b')] });
    model.renderBase(context(), 400, 200);
    expect(model.setPointer(160, 150)).toBe(true);
    const datum = model.getTooltipDatumSnapshot()!.data as CartesianTooltipDatum;
    expect(datum.values.map((value) => [value.id, value.x])).toEqual([['b', 1]]);
    expect(model.getTooltipDatumSnapshot()!.anchor.x).toBe(175);
    expect(model.getHoveredBarKey()).toBe('b:1');
    model.setPointer(140, 150);
    expect(model.getHoveredBarKey()).toBe('a:1');
    const ctx = context();
    model.renderBase(ctx, 400, 200);
    const hovered = vi.mocked(ctx.drawRoundedRect).mock.calls.filter((call) => call[4]?.fillColor !== vi.mocked(ctx.drawRoundedRect).mock.calls[0]?.[4]?.fillColor);
    expect(hovered.map((call) => call[0])).toEqual([100]);
  });
});

describe('Cartesian saved viewport across axis types', () => {
  it('discards a saved range that is invalid after switching to a logarithmic axis', () => {
    const series: CartesianLineSeries[] = [{ id: 'v', name: 'v', color: '#123456', data: [{ x: 1, y: 1 }, { x: 10, y: 100 }] }];
    const model = new CartesianChartModel({ showAxes: false, series });
    model.renderBase(context(), 400, 200);
    model.setInteractionDomains({ x: { min: -5, max: 20 }, y: { min: -50, max: 150 } });
    model.renderBase(context(), 400, 200);
    model.updateOptions({ xAxis: { type: 'log' }, yAxis: { type: 'log' } });
    expect(() => model.renderBase(context(), 400, 200)).not.toThrow();
    const domains = model.getVisibleDomains()!;
    expect(domains.x.min).toBeGreaterThan(0);
    expect(domains.y.min).toBeGreaterThan(0);
    model.setInteractionDomains({ x: { min: 2, max: 5 } });
    model.renderBase(context(), 400, 200);
    expect(model.getVisibleDomains()!.x).toEqual({ min: 2, max: 5 });
    model.setInteractionDomains({ x: { min: -1, max: 5 } });
    expect(() => model.renderBase(context(), 400, 200)).not.toThrow();
    expect(model.getVisibleDomains()!.x.min).toBeGreaterThan(0);
  });
});
