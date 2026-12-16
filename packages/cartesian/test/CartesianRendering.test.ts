/** Checks that cartesian rendering keeps a badge wholly inside the plot when its axis gutter is too narrow. */

import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import { describe,expect,it,vi } from 'vitest';
import { createContext,options } from './fixtures/cartesianModel';
import { drawAxisBadge } from '@fae-suite/charts-core';

describe('Cartesian rendering', () => {
  it('keeps a badge wholly inside the plot when its axis gutter is too narrow', () => {
    const plot = { width: 300, height: 220, left: 28, top: 32, right: 270, bottom: 204 };
    const context = createContext();
    for (const side of ['left', 'right', 'top', 'bottom'] as const) {
      const badge = drawAxisBadge(context, plot, side, 17, '123456.78', 14, 6, 'Canvas', 'CanvasText', [], { fallbackInside: true })!;
      if (side === 'top') expect(badge.y + badge.height).toBeLessThanOrEqual(plot.top);
      else {
        expect(badge.x).toBeGreaterThanOrEqual(plot.left);
        expect(badge.x + badge.width).toBeLessThanOrEqual(plot.right);
        expect(badge.y).toBeGreaterThanOrEqual(plot.top);
        expect(badge.y + badge.height).toBeLessThanOrEqual(plot.bottom);
      }
    }
  });

  it('renders rounded candles and axis badges with reversed scales and repositioned axes', () => {
    const base = createContext();
    const overlay = createContext();
    const model = new CartesianChartModel({
      xAxis: { position: 'top', reverse: true, format: (x) => `Time ${x}` },
      yAxis: { position: 'right', reverse: true, format: (y) => `Price ${y.toFixed(2)}` },
      showCrosshairLabels: true,
      series: [{ id: 'price', name: 'Price', type: 'candlestick', data: [
        { time: 1, open: 90, high: 105, low: 87, close: 102 },
        { time: 2, open: 102, high: 108, low: 90, close: 95 },
      ] }],
    }, () => 6, () => 7);
    model.renderBase(base, 540, 300);
    expect(base.drawRoundedRect).toHaveBeenCalledWith(expect.any(Number), expect.any(Number),
      expect.any(Number), expect.any(Number), expect.objectContaining({ radius: 6 }));
    expect(model.setDataCursorAt(2)).toBe(true);
    model.renderInteraction(overlay, 540, 300);
    expect(overlay.drawLine).toHaveBeenCalledTimes(2);
    expect(overlay.drawRoundedRect).toHaveBeenCalledTimes(2);
    expect(overlay.drawText).toHaveBeenCalledWith('Time 2', expect.any(Number), expect.any(Number), expect.any(Object));
    expect(overlay.drawText).toHaveBeenCalledWith('Price 95.00', expect.any(Number), expect.any(Number), expect.any(Object));
  });

  it.each([false, true])('pins the last visible close to the price scale edge (reverse %s)', reverse => {
    const base = createContext();
    const overlay = createContext();
    const model = new CartesianChartModel({
      xAxis: { min: 0, max: 1.98 },
      yAxis: { min: 80, max: 120, reverse, format: value => value.toFixed(2) },
      plotInsets: { top: 10, bottom: 30, right: 64 },
      markerLines: [{ id: 'last', axis: 'y', lastVisibleOf: 'price', axisLabel: true, dash: [2, 3], strokeWidth: 1 }],
      series: [{ id: 'price', name: 'Price', type: 'candlestick', data: [
        { time: 1, open: 95, high: 105, low: 90, close: 100 },
        { time: 2, open: 100, high: 136, low: 98, close: 135 },
        { time: 3, open: 135, high: 140, low: 105, close: 110 },
      ] }],
    }, undefined, undefined, true);
    model.renderBase(base, 400, 240);
    model.renderInteraction(overlay, 400, 240);
    const edge = reverse ? 209.5 : 10.5;
    expect(base.drawLine).toHaveBeenCalledWith(expect.any(Number), edge, 336, edge, expect.objectContaining({ dash: [2, 3] }));
    expect(overlay.drawText).toHaveBeenCalledWith('135.00', expect.any(Number), expect.any(Number), expect.any(Object));
  });

  it('insets the price badge and gives a colliding crosshair badge priority', () => {
    const base = createContext();
    const idle = createContext();
    const hover = createContext();
    const model = new CartesianChartModel({
      yAxis: { position: 'right', min: 80, max: 120 },
      plotInsets: { right: 64 },
      markerLines: [{ id: 'last', axis: 'y', value: 100, color: 'green', label: 'Last', axisLabel: true }],
      showCrosshair: true,
      showCrosshairLabels: true,
      crosshair: { xLabel: false },
      series: [{ id: 'price', name: 'Price', data: [{ x: 1, y: 100 }] }],
    }, undefined, undefined, true);

    model.renderBase(base, 400, 240);
    model.renderInteraction(idle, 400, 240);
    const [[x, , width]] = vi.mocked(idle.drawRoundedRect).mock.calls;
    expect(x).toBeGreaterThan(336);
    expect(x + width).toBeLessThan(400);
    expect(model.setDataCursorAt(1)).toBe(true);
    model.renderInteraction(hover, 400, 240);
    expect(hover.drawRoundedRect).toHaveBeenCalledTimes(1);
    expect(hover.drawText).not.toHaveBeenCalledWith('Last', expect.any(Number), expect.any(Number), expect.any(Object));
  });

  it("never overlaps neighboring x-axis labels", () => {
    const context = createContext();
    const chartOptions = options();
    chartOptions.xAxis = { min: 0, max: 10, targetTickCount: 8, format: value => `September ${value}` };
    const model = new CartesianChartModel(chartOptions);
    model.renderBase(context, 220, 180);

    const labels = vi.mocked(context.drawText).mock.calls
      .filter(([, , , textOptions]) => textOptions?.baseline === "top" && textOptions.align === "center")
      .map(([text, x]) => ({ text: String(text), x }));
    expect(labels.length).toBeGreaterThan(1);
    for (let index = 1; index < labels.length; index += 1) {
      const previous = labels[index - 1];
      const current = labels[index];
      expect(current.x - current.text.length * 3).toBeGreaterThanOrEqual(previous.x + previous.text.length * 3 + 8);
    }
  });

  it("renders axes, an area gradient, line points, and a marker through RenderContext", () => {
    const context = createContext();
    const model = new CartesianChartModel(options());
    model.renderBase(context, 640, 320);

    expect(context.clear).toHaveBeenCalledWith("transparent");
    expect(context.drawPath).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        fillColor: expect.objectContaining({ kind: "linear-gradient" }),
        closed: true,
      }),
    );
    expect(context.drawPath).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        strokeColor: "var(--chart-accent)",
        strokeWidth: 2,
      }),
    );
    expect(context.drawCircle).toHaveBeenCalledTimes(5);
    expect(context.drawText).toHaveBeenCalledWith(
      "M",
      expect.any(Number),
      expect.any(Number),
      expect.any(Object),
    );
    expect(context.drawPath).toHaveBeenCalledWith(
      expect.arrayContaining([expect.any(Object)]),
      expect.objectContaining({
        fillColor: "var(--chart-warning)",
        closed: true,
      }),
    );
  });

  it("reserves separate top bands for a legend and axis title", () => {
    const context = createContext();
    const configured = options();
    configured.legend = true;
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 640, 320);

    const titleCall = vi
      .mocked(context.drawText)
      .mock.calls.find(([text]) => text === "Y");
    expect(titleCall?.[2]).toBeGreaterThan(18);
  });

  it("supports chart-level line and tooltip-selected point markers", () => {
    const base = createContext();
    const interaction = createContext();
    const configured = options();
    configured.showLinePoints = true;
    configured.showHoverPoints = true;
    configured.series = configured.series.map(
      ({ points: _points, ...series }) => series,
    );
    const model = new CartesianChartModel(configured);

    model.renderBase(base, 640, 320);
    model.setPointer(300, 140);
    model.renderInteraction(interaction, 640, 320);

    expect(base.drawCircle).toHaveBeenCalledTimes(5);
    expect(interaction.drawCircle).toHaveBeenCalled();
  });

  it("decimates dense geometry to a bounded number of points per horizontal pixel", () => {
    const context = createContext();
    const model = new CartesianChartModel(options(20_000));
    model.renderBase(context, 320, 180);
    const lineCall = vi
      .mocked(context.drawPath)
      .mock.calls.find(
        ([, style]) => style?.strokeColor === "var(--chart-accent)",
      );
    expect(lineCall?.[0].length).toBeLessThanOrEqual(320 * 4);
  });

  it("can hide overlapping marker glyphs without removing line or tooltip data", () => {
    const context = createContext();
    const configured = options(20);
    configured.series[0].points = {
      ...configured.series[0].points,
      overlap: "hide",
      minimumGap: 1,
    };
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 120, 100);

    expect(vi.mocked(context.drawCircle).mock.calls.length).toBeLessThan(20);
    expect(context.drawPath).toHaveBeenCalledWith(
      expect.arrayContaining([expect.any(Object)]),
      expect.objectContaining({ strokeColor: "var(--chart-accent)" }),
    );
    model.setPointer(60, 50);
    const values = (
      model.getTooltipDatumSnapshot()?.data as { values: unknown[] }
    ).values;
    expect(values).toHaveLength(1);
  });

  it("renders bars and a secondary numeric axis without clipping its title", () => {
    const context = createContext();
    const configured = options();
    configured.yAxisRight = {
      title: "Delta",
      format: (value) => value.toFixed(2),
    };
    configured.series = [
      {
        id: "bars",
        name: "Volume",
        type: "bar",
        color: "var(--chart-accent)",
        data: [
          { x: 1, y: 10 },
          { x: 2, y: 20 },
        ],
      },
      {
        id: "right",
        name: "Delta",
        yAxis: "right",
        color: "var(--chart-positive)",
        data: [
          { x: 1, y: 0.2 },
          { x: 2, y: 0.4 },
        ],
      },
    ];
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 440, 230);

    expect(context.drawRoundedRect).toHaveBeenCalledTimes(2);
    expect(context.drawRoundedRect).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.objectContaining({
        fillColor: "color-mix(in srgb, var(--chart-accent) var(--chart-mark-fill, 80%), transparent)",
        strokeColor: "color-mix(in srgb, var(--chart-accent) var(--chart-mark-stroke, 92%), transparent)",
        strokeWidth: 1.5,
        radius: 3,
      }),
    );
    expect(context.drawText).toHaveBeenCalledWith(
      "Delta",
      expect.any(Number),
      expect.any(Number),
      expect.objectContaining({ align: "right" }),
    );
  });

  it("uses one minimum-interval width so irregular histogram bars stay equal and never overlap", () => {
    const context = createContext();
    const configured = options();
    configured.series = [
      {
        id: "irregular-bars",
        name: "Open Interest",
        type: "bar",
        color: "var(--chart-accent)",
        barWidthRatio: 0.68,
        data: [
          65_000, 70_000, 74_000, 75_000, 76_000, 77_000, 79_000, 82_000,
          87_000,
        ].map((x, index) => ({
          x,
          y: (index + 1) * 10,
        })),
      },
    ];
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 440, 230);

    const bars = vi
      .mocked(context.drawRoundedRect)
      .mock.calls.map(([x, _y, width]) => ({
        left: x,
        right: x + width,
        width,
      }));
    expect(new Set(bars.map((bar) => bar.width.toFixed(6))).size).toBe(1);
    for (let index = 1; index < bars.length; index += 1) {
      expect(bars[index - 1].right).toBeLessThan(bars[index].left);
    }
  });
});
