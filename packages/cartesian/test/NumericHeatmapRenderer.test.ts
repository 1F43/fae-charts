/** Checks that numeric heatmap renderer exposes the painted center color for labels including signed highlight and opacity. */

import type { NumericHeatmapCell,NumericHeatmapStyle } from '@fae-suite/charts-cartesian/heatmap';
import { createHeatmapContrast,numericHeatmapColorBounds,numericHeatmapIntensity,numericHeatmapPalettes,NumericHeatmapRenderer } from '@fae-suite/charts-cartesian/heatmap';
import type { RenderContext } from '@fae-suite/charts-core';
import { parseRenderColor } from '@fae-suite/charts-core';
import { describe,expect,it,vi } from 'vitest';

const style: NumericHeatmapStyle = { positiveColors: ['#000000', '#ffffff'], negativeColors: ['#000000', '#ff0000'] };
const projection = { bounds: { left: 0, top: 0, right: 100, bottom: 100 }, xToCoordinate: (x: number) => x, yToCoordinate: (y: number) => y };
const cell = (value: number, overrides: Partial<NumericHeatmapCell> = {}): NumericHeatmapCell =>
  ({ xStart: 10, xEnd: 20, yStart: 10, yEnd: 20, value, ...overrides });

function context() {
  return { save: vi.fn(), restore: vi.fn(), clipRect: vi.fn(), drawRect: vi.fn(), clear: vi.fn() } as unknown as RenderContext;
}

describe('NumericHeatmapRenderer', () => {
  it('raises composited contrast on dark and light backdrops while preserving alpha and already visible colors', () => {
    const luminance = (rgb: number[]) => rgb.map(value => value / 255)
      .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index]!, 0);
    for (const [backdrop, source] of [['#172034', '#101019'], ['#ffffff', '#eeeeee']]) {
      const original = parseRenderColor(source!);
      const input = `rgba(${original[0]}, ${original[1]}, ${original[2]}, 0.245)`;
      const output = parseRenderColor(createHeatmapContrast(backdrop, 1.4)(input));
      const background = parseRenderColor(backdrop!);
      const painted = luminance(output.slice(0, 3).map((value, index) => value * output[3] + background[index]! * (1 - output[3])));
      const under = luminance(background.slice(0, 3));
      expect((Math.max(painted, under) + 0.05) / (Math.min(painted, under) + 0.05)).toBeGreaterThanOrEqual(1.4);
      expect(output[3]).toBe(0.245);
    }
    expect(createHeatmapContrast('#000000', 1.4)('#ffffff')).toBe('#ffffff');
    expect(createHeatmapContrast('#000000', 3)('rgba(0, 0, 0, 0)')).toBe('rgba(0, 0, 0, 0)');
    expect(parseRenderColor(createHeatmapContrast('#000000', 21)('rgba(0, 0, 0, 0.01)'))).toEqual([255, 255, 255, 0.01]);
    for (const ratio of [undefined, NaN, Infinity, 0, 1]) expect(createHeatmapContrast('#000000', ratio)('#101019')).toBe('#101019');
    expect(createHeatmapContrast('transparent', 1.4)('#101019')).toBe('#101019');
  });

  it('keys contrast LUTs by ratio and backdrop, matches labels, and never paints filtered/absent cells', () => {
    const renderer = new NumericHeatmapRenderer(), drawing = context();
    const settings = { positiveColors: ['#777777'], opacity: 0.7, backgroundColor: '#777777', minimumContrastRatio: 1.4, minimumValue: 2 };
    const result = renderer.render(drawing, [cell(0), cell(NaN), cell(1), cell(10)], projection, settings);
    expect(result.drawnCells).toBe(1);
    const color = renderer.colorForValue(10, result, settings);
    expect(color).toBe(vi.mocked(drawing.drawRect).mock.calls[0][4]?.fillColor);
    expect(renderer.colorForValue(10, result, { ...settings, minimumContrastRatio: 2 })).not.toBe(color);
    expect(renderer.colorForValue(10, result, { ...settings, backgroundColor: '#ffffff' })).not.toBe(color);
    expect(renderer.render(context(), [cell(10)], projection, { ...settings, opacity: 0 }).drawnCells).toBe(0);
    expect(parseRenderColor(renderer.colorForValue(10, result, { ...settings, opacity: 0 }))[3]).toBe(0);
    const highlight = { ...settings, highlightAbove: 5, highlightColor: '#777777' };
    const highlighted = context();
    renderer.render(highlighted, [cell(10)], projection, highlight);
    expect(renderer.colorForValue(10, result, highlight)).toBe(vi.mocked(highlighted.drawRect).mock.calls[0][4]?.fillColor);
  });

  it('exposes the painted center color for labels including signed highlight and opacity', () => {
    const renderer = new NumericHeatmapRenderer();
    const drawing = context();
    const settings = { ...style, opacity: 0.6, highlightAbove: 50, highlightColor: '#00ff00' };
    const result = renderer.render(drawing, [cell(20), cell(-80)], projection, settings);
    expect(renderer.colorForValue(20, result, settings)).toBe(vi.mocked(drawing.drawRect).mock.calls[0][4]?.fillColor);
    expect(parseRenderColor(renderer.colorForValue(-80, result, settings))).toEqual([0, 255, 0, 0.6]);
    expect(renderer.colorForValue(NaN, result, settings)).toBe('transparent');
  });

  it('clips irregular cells and reversed axes, without clearing the host', () => {
    const drawing = context();
    const result = new NumericHeatmapRenderer().render(drawing, [cell(50, { xStart: -10, xEnd: 120, yStart: 20, yEnd: 90 })],
      { ...projection, yToCoordinate: y => 100 - y }, style);
    expect(result.drawnCells).toBe(1);
    expect(drawing.drawRect).toHaveBeenCalledWith(0, 10, 100, 70, { fillColor: 'rgba(255, 255, 255, 1.000000)', pixelSnap: false });
    expect(drawing.clear).not.toHaveBeenCalled();
    expect(drawing.restore).toHaveBeenCalledOnce();
  });

  it('excludes invalid, filtered, zero, degenerate and offscreen cells from normalization', () => {
    const drawing = context();
    const result = new NumericHeatmapRenderer().render(drawing, [cell(10), cell(20), cell(100, { xStart: 110, xEnd: 120 }),
      cell(NaN), cell(0), cell(500, { yEnd: 10 }), cell(200, { xEnd: Infinity }), cell(900)], projection,
    { ...style, maximumValue: 100 });
    expect(result).toEqual({ drawnCells: 2, maximum: 20, colorMinimum: 10, colorMaximum: 20 });
  });

  it('uses independent signed palettes, fixed magnitude scaling and opacity', () => {
    const drawing = context();
    new NumericHeatmapRenderer().render(drawing, [cell(100), cell(-100)], projection,
      { ...style, normalization: 'fixed', maximum: 100, opacity: 0.5 });
    expect(vi.mocked(drawing.drawRect).mock.calls.map(call => parseRenderColor(call[4]?.fillColor as string)))
      .toEqual([[255, 255, 255, 0.5], [255, 0, 0, 0.5]]);
  });

  it('highlights large magnitudes rather than excluding them and can fade low levels', () => {
    const drawing = context();
    new NumericHeatmapRenderer().render(drawing, [cell(1), cell(-20)], projection,
      { ...style, lowLevelTransparency: true, highlightAbove: 15, highlightColor: '#00ff00' });
    expect(vi.mocked(drawing.drawRect).mock.calls.map(call => parseRenderColor(call[4]?.fillColor as string)))
      .toEqual([[0, 0, 0, 0], [0, 255, 0, 1]]);
  });

  it('preserves nonzero low heat opacity instead of rounding it to whole percentages', () => {
    const renderer = new NumericHeatmapRenderer(), drawing = context();
    const settings = { ...style, normalization: 'fixed' as const, maximum: 100, opacity: 0.7, lowLevelTransparency: true };
    const result = renderer.render(drawing, [cell(0.4), cell(-0.4)], projection, settings);
    for (const call of vi.mocked(drawing.drawRect).mock.calls) {
      expect(parseRenderColor(call[4]?.fillColor as string)[3]).toBeCloseTo(0.7 / 255, 6);
    }
    expect(parseRenderColor(renderer.colorForValue(0.4, result, settings))[3]).toBeCloseTo(0.7 / 255, 6);
    const highlight = { ...settings, opacity: 0.004, highlightAbove: 0.1, highlightColor: '#ffffff' };
    expect(parseRenderColor(renderer.colorForValue(0.4, result, highlight))[3]).toBe(0.004);
  });

  it('supports an explicit low-level opacity floor without painting absent/zero values', () => {
    const renderer = new NumericHeatmapRenderer(), drawing = context();
    const settings = { ...style, opacity: 0.7, lowLevelTransparency: true, lowLevelOpacity: 0.35 };
    const result = renderer.render(drawing, [cell(1), cell(-100), cell(0), cell(NaN)], projection, settings);
    expect(result.drawnCells).toBe(2);
    expect(vi.mocked(drawing.drawRect).mock.calls.map(call => parseRenderColor(call[4]?.fillColor as string)[3])).toEqual([0.245, 0.7]);
    expect(parseRenderColor(renderer.colorForValue(1, result, settings))[3]).toBe(0.245);
    // Changing only the floor must invalidate the color LUT and label lookup.
    expect(parseRenderColor(renderer.colorForValue(1, result, { ...settings, lowLevelOpacity: 0.6 }))[3]).toBe(0.42);
    expect(parseRenderColor(renderer.colorForValue(1, result, { ...settings,
      positiveColors: ['rgba(255, 255, 255, 0.5)'] }))[3]).toBe(0.1225);
  });

  it('clamps finite opacity floors and preserves the zero-floor default and disabled fading', () => {
    const renderer = new NumericHeatmapRenderer();
    const settings = { ...style, opacity: 0.7, lowLevelTransparency: true };
    const result = renderer.render(context(), [cell(1), cell(100)], projection, settings);
    for (const floor of [undefined, -1, NaN, Infinity]) {
      expect(parseRenderColor(renderer.colorForValue(1, result, { ...settings, lowLevelOpacity: floor }))[3]).toBe(0);
    }
    expect(parseRenderColor(renderer.colorForValue(1, result, { ...settings, lowLevelOpacity: 2 }))[3]).toBe(0.7);
    expect(parseRenderColor(renderer.colorForValue(1, result, { ...settings, lowLevelOpacity: 0.2, lowLevelTransparency: false }))[3]).toBe(0.7);
  });

  it('handles all-zero data explicitly and refuses an invalid fixed ceiling', () => {
    const renderer = new NumericHeatmapRenderer();
    expect(renderer.render(context(), [cell(0)], projection, style).drawnCells).toBe(0);
    expect(renderer.render(context(), [cell(0)], projection, { ...style, showZero: true }).drawnCells).toBe(1);
    expect(renderer.render(context(), [cell(2)], projection, { ...style, normalization: 'fixed', maximum: 0 }).drawnCells).toBe(0);
  });

  it('interpolates contiguous rows but never bridges gaps or opposite signs', () => {
    const drawing = context();
    new NumericHeatmapRenderer().render(drawing, [cell(10), cell(20, { yStart: 20, yEnd: 30 }),
      cell(30, { yStart: 40, yEnd: 50 }), cell(-40, { yStart: 50, yEnd: 60 })], projection,
    { ...style, smoothing: 'manual', smoothingAmount: 100 });
    const paints = vi.mocked(drawing.drawRect).mock.calls.map(call => call[4]?.fillColor);
    expect(paints[0]).toMatchObject({ kind: 'linear-gradient' });
    expect(paints[1]).toMatchObject({ kind: 'linear-gradient' });
    expect(typeof paints[2]).toBe('string');
    expect(typeof paints[3]).toBe('string');
    expect(drawing.drawRect).toHaveBeenCalledTimes(4);
  });

  it('can release and reuse palettes, and restores host state if drawing fails', () => {
    const renderer = new NumericHeatmapRenderer();
    const drawing = context();
    renderer.render(drawing, [cell(20)], projection, style);
    renderer.dispose();
    vi.mocked(drawing.drawRect).mockImplementation(() => { throw new Error('backend failure'); });
    expect(() => renderer.render(drawing, [cell(20)], projection, style)).toThrow('backend failure');
    expect(drawing.restore).toHaveBeenCalledTimes(2);
  });

  it('implements magnitude-range cutoff and contrast, not population quantiles', () => {
    const options = { ...style, upperCutoffPercent: 20, contrastPercent: 10 };
    expect(numericHeatmapColorBounds(10, 110, options)).toEqual({ colorMinimum: 20, colorMaximum: 90 });
    expect(numericHeatmapIntensity(20, 20, 90, options)).toBe(0);
    expect(numericHeatmapIntensity(55, 20, 90, options)).toBe(0.5);
    expect(numericHeatmapIntensity(110, 20, 90, options)).toBe(1);
    expect(numericHeatmapIntensity(55, 20, 90, { ...options, powerScale: { enabled: true, value: 2 } })).toBe(0.25);
  });

  it('provides twenty named palettes, including four signed schemes', () => {
    const palettes = Object.values(numericHeatmapPalettes);
    expect(palettes).toHaveLength(20);
    expect(palettes.filter(palette => palette.positiveColors !== palette.negativeColors)).toHaveLength(4);
  });
});
