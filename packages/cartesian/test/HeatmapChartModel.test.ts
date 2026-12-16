/** Checks that heatmap chart model keeps the space between themed cells out of the hover target. */

import { describe, expect, it, vi } from 'vitest';
import { defaultChartMetrics, type RenderContext } from '@fae-suite/charts-core';
import { HeatmapChartModel } from '@fae-suite/charts-cartesian/heatmap';
import { lookupHeatmapCellIndex, normalizeHeatmapData } from '@fae-suite/charts-cartesian/heatmap';

function createContext(): RenderContext {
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
    getFont: vi.fn(() => 'font'),
    measureText: vi.fn((text: string) => text.length * 6),
    invalidateColorCache: vi.fn(),
  };
}

function options() {
  return {
    xAxis: { categories: ['90%', '100%', '110%'], title: 'Moneyness' },
    yAxis: { categories: ['7D', '30D'], title: 'Expiry' },
    colorScale: { min: 10, max: 40, colors: ['rgb(0, 0, 255)', 'rgb(255, 0, 0)'] },
    style: {
      backgroundColor: 'rgb(20, 20, 20)',
      cellBorderColor: 'rgb(40, 40, 40)',
      selectionColor: 'rgb(120, 60, 200)',
    },
    cells: [
      { xIndex: 0, yIndex: 0, value: 10, data: { strike: 90 } },
      { xIndex: 1, yIndex: 0, value: 20, data: { strike: 100 } },
      { xIndex: 2, yIndex: 1, value: 40, data: { strike: 110 } },
    ],
  };
}

describe('HeatmapChartModel', () => {
  it('keeps the space between themed cells out of the hover target', () => {
    const model = new HeatmapChartModel(options());
    model.setTheme({ metrics: { ...defaultChartMetrics, heatmapCellGap: 12 } });
    model.renderBase(createContext(), 600, 300);
    const layout = model.getInteractionLayout()!;
    model.setPointer(layout.xPixel(0.5), layout.yPixel(0.5));
    expect(model.getTooltipDatumSnapshot()?.data).toMatchObject({ value: 10 });
    model.setPointer(layout.xPixel(1) + 2, layout.yPixel(0.5));
    expect(model.getTooltipDatumSnapshot()).toBeNull();
  });

  it('retains original cell indices when the visible window and axis direction change', () => {
    const source = options();
    const model = new HeatmapChartModel({ ...source, xAxis: { ...source.xAxis, reverse: true, position: 'top' } });
    model.setViewWindow({ x: { min: 1, max: 3 }, y: { min: 0, max: 2 } });
    const context = createContext();
    model.renderBase(context, 600, 300);
    const layout = model.getInteractionLayout()!;
    expect(context.drawRect).toHaveBeenCalledTimes(2);
    expect(model.getViewport().x).toEqual(['100%', '110%']);
    expect(model.setPointer(layout.xPixel(2.5), layout.yPixel(1.5))).toBe(true);
    expect(model.getTooltipDatumSnapshot()?.data).toMatchObject({ xIndex: 2, yIndex: 1, value: 40, data: { strike: 110 } });
  });

  it('uses the category weight for both label measurement and painting without changing the other axis', () => {
    const context = createContext();
    const regular = { weight: 400 };
    const semibold = { weight: 600 };
    vi.mocked(context.getFont).mockImplementation((_size, weight) => weight === 600 ? semibold : regular);
    const source = options();
    const model = new HeatmapChartModel({ ...source, xAxis: { ...source.xAxis, labelFontWeight: 600 } });
    model.renderBase(context, 600, 300);
    expect(context.measureText).toHaveBeenCalledWith('90%', expect.any(Number), semibold);
    expect(context.drawText).toHaveBeenCalledWith('90%', expect.any(Number), expect.any(Number), expect.objectContaining({ font: semibold }));
    expect(context.drawText).toHaveBeenCalledWith('7D', expect.any(Number), expect.any(Number), expect.objectContaining({ font: regular }));
  });

  it('normalizes valid cells, rejects malformed cells, and applies last-write duplicate semantics', () => {
    const data = normalizeHeatmapData([
      { xIndex: 0, yIndex: 0, value: 1 },
      { xIndex: 0, yIndex: 0, value: 2 },
      { xIndex: 8, yIndex: 0, value: 3 },
      { xIndex: 1.5, yIndex: 0, value: 4 },
      { xIndex: 1, yIndex: 0, value: Number.NaN },
    ], 2, 2);
    expect(data.values).toEqual(new Float64Array([2]));
    expect(lookupHeatmapCellIndex(data, 0)).toBe(0);
    expect(lookupHeatmapCellIndex(data, 1)).toBe(-1);
  });

  it('renders retained cells and isolates the hover outline on the interaction layer', () => {
    const base = createContext();
    const interaction = createContext();
    const model = new HeatmapChartModel(options());
    model.renderBase(base, 600, 300);

    expect(base.drawRect).toHaveBeenCalledTimes(3);
    expect(vi.mocked(base.drawLine).mock.calls.filter((call) => call[4]?.dash).length).toBe(3);
    expect(base.drawRect).toHaveBeenCalledWith(
      expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number),
      expect.objectContaining({ fillColor: expect.stringMatching(/^rgba\(/), strokeColor: 'rgb(40, 40, 40)' }),
    );
    expect(model.setPointer(230, 200)).toBe(true);
    model.renderInteraction(interaction, 600, 300);
    expect(interaction.drawRect).toHaveBeenCalledWith(
      expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number),
      expect.objectContaining({ strokeColor: 'rgb(120, 60, 200)', strokeWidth: 2 }),
    );
    expect(model.getTooltipDatumSnapshot()?.data).toEqual(expect.objectContaining({ xCategory: expect.any(String), value: expect.any(Number) }));
  });

  it('links a color-scale interval to every matching real cell on the interaction layer', () => {
    const base = createContext();
    const interaction = createContext();
    const model = new HeatmapChartModel(options());
    model.renderBase(base, 600, 300);

    expect(model.setColorScaleHover({ value: 15, lower: 9, upper: 21 })).toBe(true);
    expect(model.hasInteraction()).toBe(true);
    model.renderInteraction(interaction, 600, 300);

    expect(interaction.drawRect).toHaveBeenCalledTimes(2);
    expect(interaction.drawRect).toHaveBeenCalledWith(
      expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number),
      expect.objectContaining({ strokeColor: 'rgb(120, 60, 200)', strokeWidth: 2 }),
    );
    expect(model.setColorScaleHover(null)).toBe(true);
    expect(model.hasInteraction()).toBe(false);
  });

  it('insets rounded cells by the configured gap and excludes the gap from hit testing', () => {
    const base = createContext();
    const interaction = createContext();
    const model = new HeatmapChartModel({ ...options(), cell: { gap: 12, radius: 8 } });
    model.renderBase(base, 600, 300);

    expect(base.drawRoundedRect).toHaveBeenCalledTimes(3);
    const firstCell = vi.mocked(base.drawRoundedRect).mock.calls[0];
    expect(firstCell[0]).toBeGreaterThan(37);
    expect(firstCell[2]).toBeLessThan(177);
    expect(firstCell[4]).toEqual(expect.objectContaining({ radius: 8 }));
    expect(model.setPointer(38, 200)).toBe(false);
    expect(model.setPointer(60, 200)).toBe(true);
    model.renderInteraction(interaction, 600, 300);
    expect(interaction.drawRoundedRect).toHaveBeenCalledWith(
      expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number),
      expect.objectContaining({ radius: 8 }),
    );
  });

  it('uses sparse lookup storage for very large mostly-empty category grids', () => {
    const data = normalizeHeatmapData([{ xIndex: 1, yIndex: 2, value: 3 }], 2_000, 2_000);
    expect(data.cellLookup).toBeInstanceOf(Map);
    expect(lookupHeatmapCellIndex(data, 2 * 2_000 + 1)).toBe(0);
  });
});

it('shows category labels over an empty slot without reporting a cell', () => {
  const model = new HeatmapChartModel({ ...options(), showCrosshair: true, showCrosshairLabels: true });
  model.renderBase(createContext(), 600, 300);
  const layout = model.getInteractionLayout()!;
  const ctx = createContext();
  model.setPointer(layout.xPixel(0.5), layout.yPixel(1.5));
  model.renderInteraction(ctx, 600, 300);
  expect(model.getTooltipDatumSnapshot()).toBeNull();
  expect(vi.mocked(ctx.drawText).mock.calls.map(call => call[0])).toEqual(['90%', '30D']);
});
