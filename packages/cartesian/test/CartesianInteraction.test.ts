/** Checks that cartesian interaction holds a shared gutter while one pane pans and releases it when the pan settles. */

import { defaultChartMetrics, sharedAxisGutters } from '@fae-suite/charts-core';
import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import { describe,expect,it,vi } from 'vitest';
import { createContext,options } from './fixtures/cartesianModel';

describe('Cartesian interaction', () => {
  it.each(['left', 'right'] as const)('fits the %s axis labels without shrinking the gutter until a pan settles', position => {
    let wide = false;
    const model = new CartesianChartModel({ ...options(), yAxis: { position, format: () => wide ? '100.000' : '9' } });
    const plotWidth = () => {
      const context = createContext();
      model.renderBase(context, 640, 320);
      return vi.mocked(context.clipRect).mock.calls[0][2];
    };
    const narrow = plotWidth();
    model.setPanning(true);
    wide = true;
    model.panHorizontal(40);
    const expanded = plotWidth();
    expect(expanded).toBeLessThan(narrow);

    for (const labelsAreWide of [false, true, false]) {
      wide = labelsAreWide;
      model.panHorizontal(40);
      expect(plotWidth()).toBe(expanded);
    }
    model.setPanning(false);
    expect(plotWidth()).toBe(narrow);

    wide = true;
    model.panHorizontal(40);
    expect(plotWidth()).toBe(expanded);
    wide = false;
    model.panHorizontal(40);
    expect(plotWidth()).toBe(narrow);
  });

  it('holds a shared gutter while one pane pans and releases it when the pan settles', () => {
    const primary = new CartesianChartModel({ ...options(), yAxis: { format: () => '9' } });
    let wide = true;
    const peer = new CartesianChartModel({ ...options(), yAxis: { format: () => wide ? '100.000' : '9' } });
    const gutters = sharedAxisGutters(() => {});
    primary.alignAxes((left, right) => gutters.measure(left, right, 0));
    peer.alignAxes((left, right) => gutters.measure(left, right, 1));
    peer.renderBase(createContext(), 640, 320);
    primary.renderBase(createContext(), 640, 320);
    const aligned = primary.getTooltipBounds()!.left;

    primary.setPanning(true);
    primary.panHorizontal(40);
    primary.renderBase(createContext(), 640, 320);
    wide = false;
    peer.panHorizontal(40);
    peer.renderBase(createContext(), 640, 320);
    expect(peer.getTooltipBounds()!.left).toBe(aligned);

    primary.setPanning(false);
    primary.renderBase(createContext(), 640, 320);
    expect(primary.getTooltipBounds()!.left).toBeLessThan(aligned);
  });

  it("keeps auxiliary area series out of tooltip data", () => {
    const context = createContext();
    const configured = options();
    configured.series = [
      ...configured.series,
      {
        id: "area-helper",
        name: "Area helper",
        color: "var(--chart-negative)",
        includeInTooltip: false,
        lineVisible: false,
        data: configured.series[0].data,
      },
    ];
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 640, 320);
    model.setPointer(300, 140);

    const values = (
      model.getTooltipDatumSnapshot()?.data as { values: Array<{ id: string }> }
    ).values;
    expect(values.map((value) => value.id)).toEqual(["line"]);
  });

  it("keeps pointer rendering on the interaction plane and exposes generic tooltip data", () => {
    const base = createContext();
    const interaction = createContext();
    const model = new CartesianChartModel(options());
    const move = vi.fn();
    model.subscribeCrosshair({ move });
    model.renderBase(base, 640, 320);

    expect(model.setPointer(300, 140)).toBe(true);
    model.renderInteraction(interaction, 640, 320);

    expect(move).toHaveBeenCalledOnce();
    expect(model.getTooltipDatumSnapshot()?.data).toEqual(
      expect.objectContaining({ values: expect.any(Array) }),
    );
    expect(interaction.drawLine).toHaveBeenCalledTimes(1);
    expect(base.drawPath).toHaveBeenCalledTimes(3); // area, line, and marker arrow
  });

  it("keeps a usable domain when panning after an extreme zoom", () => {
    const model = new CartesianChartModel(options());
    model.renderBase(createContext(), 640, 320);
    for (let step = 0; step < 400; step += 1) {
      model.zoomHorizontalAt(320, 50);
      model.renderBase(createContext(), 640, 320);
    }
    const zoomed = model.getVisibleDomains()!.x;
    expect(zoomed.max).toBeGreaterThan(zoomed.min);
    model.panHorizontal(1);
    model.renderBase(createContext(), 640, 320);
    const panned = model.getVisibleDomains()!.x;
    expect(panned.max - panned.min).toBeCloseTo(zoomed.max - zoomed.min, 12);
  });

  it("pans, zooms around the pointer, and resets the numeric viewport", () => {
    const initialContext = createContext();
    const model = new CartesianChartModel(options());
    model.renderBase(initialContext, 640, 320);
    const initialDomains = model.getVisibleDomains();

    expect(model.panHorizontal(40)).toBe(true);
    const pannedContext = createContext();
    model.renderBase(pannedContext, 640, 320);
    const pannedDomains = model.getVisibleDomains();
    expect(pannedDomains!.x.min).toBeLessThan(initialDomains!.x.min);
    expect(pannedDomains!.x.max - pannedDomains!.x.min).toBeCloseTo(
      initialDomains!.x.max - initialDomains!.x.min,
      10,
    );

    expect(model.panHorizontal(40)).toBe(true);
    const twicePannedContext = createContext();
    model.renderBase(twicePannedContext, 640, 320);
    const twicePannedDomains = model.getVisibleDomains();
    expect(twicePannedDomains!.x.min).toBeLessThan(pannedDomains!.x.min);

    expect(model.zoomHorizontalAt(320, 1.2)).toBe(true);
    const zoomedContext = createContext();
    model.renderBase(zoomedContext, 640, 320);
    const zoomedDomains = model.getVisibleDomains();
    expect(zoomedDomains!.x.max - zoomedDomains!.x.min).toBeLessThan(
      twicePannedDomains!.x.max - twicePannedDomains!.x.min,
    );

    model.resetView();
    const resetContext = createContext();
    model.renderBase(resetContext, 640, 320);
    expect(model.getVisibleDomains()).toEqual(initialDomains);
  });

  it("keeps a zoomed viewport anchored to advancing live data when followLatest is enabled", () => {
    const configured = options();
    configured.xAxis = { ...configured.xAxis, followLatest: true };
    const model = new CartesianChartModel(configured);
    model.renderBase(createContext(), 640, 320);
    model.zoomHorizontalAt(320, 1.2);
    model.renderBase(createContext(), 640, 320);
    const before = model.getVisibleDomains()!.x;

    const updated = options();
    updated.xAxis = { ...updated.xAxis, followLatest: true };
    updated.series[0].data = [
      ...updated.series[0].data,
      { x: updated.series[0].data.at(-1)!.x + 5, y: 42 },
    ];
    model.setOptions(updated);
    model.renderBase(createContext(), 640, 320);
    const after = model.getVisibleDomains()!.x;

    expect(after.max - after.min).toBeCloseTo(before.max - before.min, 10);
    expect(after.max).toBeCloseTo(before.max + 5, 10);
  });

  it("renders the active observation with its configured hover color and radius", () => {
    const base = createContext();
    const interaction = createContext();
    const configured = options();
    configured.series[0].points = {
      ...configured.series[0].points,
      overlap: "hide",
      hover: {
        fillColor: "var(--chart-selection)",
        strokeColor: "var(--chart-background)",
        radius: 5,
      },
    };
    const model = new CartesianChartModel(configured);
    model.renderBase(base, 640, 320);
    model.setPointer(300, 140);
    model.renderInteraction(interaction, 640, 320);

    expect(interaction.drawCircle).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      5,
      expect.objectContaining({
        fillColor: "var(--chart-selection)",
        strokeColor: "var(--chart-background)",
      }),
    );
  });

  it("supports scatter-only series and nearest-point interaction", () => {
    const context = createContext();
    const configured = options();
    configured.series[0].lineVisible = false;
    configured.interaction = { mode: "nearest" };
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 640, 320);

    expect(context.drawPath).toHaveBeenCalledTimes(2); // area and marker arrow
    expect(model.setPointer(400, 150)).toBe(true);
    expect(
      (model.getTooltipDatumSnapshot()?.data as { values: unknown[] }).values,
    ).toHaveLength(1);
    expect(model.setPointer(10, 10)).toBe(true); // clears the prior hover state
    expect(model.getTooltipDatumSnapshot()).toBeNull();
  });

  it("prefers a visible scatter marker over an equally near line sample", () => {
    const context = createContext();
    const configured = options();
    configured.series = [
      ...configured.series,
      {
        id: "scatter",
        name: "Scatter",
        color: "var(--chart-selection)",
        lineVisible: false,
        data: configured.series[0].data,
        points: { visible: true, radius: 3 },
      },
    ];
    configured.interaction = { mode: "nearest" };
    const model = new CartesianChartModel(configured);
    model.renderBase(context, 640, 320);
    model.setPointer(400, 150);

    const values = (
      model.getTooltipDatumSnapshot()?.data as { values: Array<{ id: string }> }
    ).values;
    expect(values[0].id).toBe("scatter");
  });

  it("highlights the complete hovered bar in the base pass without drawing a hover dot", () => {
    const base = createContext();
    const interaction = createContext();
    const configured = options();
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
    ];
    const model = new CartesianChartModel(configured);
    model.renderBase(base, 440, 230);
    model.setPointer(300, 120);
    vi.mocked(base.drawRoundedRect).mockClear();

    model.renderBase(base, 440, 230);
    model.renderInteraction(interaction, 440, 230);

    const bars = vi.mocked(base.drawRoundedRect).mock.calls;
    expect(bars).toHaveLength(2);
    expect(
      bars.filter(([, , , , style]) => style?.strokeWidth === defaultChartMetrics.markHoverStrokeWidth),
    ).toHaveLength(1);
    expect(interaction.drawCircle).not.toHaveBeenCalled();
    expect(model.getHoveredBarKey()).toMatch(/^bars:/);
  });
});

it('selects the closest point even when several observations are closer in X', () => {
  const model = new CartesianChartModel({
    showAxes: false, plotInsets: { left: 0, right: 0, top: 0, bottom: 0 },
    xAxis: { min: 0, max: 100 }, yAxis: { min: 0, max: 100 }, interaction: { mode: 'nearest', hitRadius: 4 },
    series: [{ id: 's', name: 'Scatter', color: 'red', data: [
      { x: 49, y: 8 }, { x: 50, y: 9 }, { x: 51, y: 10 }, { x: 52, y: 75 },
    ] }],
  });
  model.renderBase(createContext(), 100, 100);
  expect(model.setPointer(50, 25)).toBe(true);
  expect(model.getTooltipDatumSnapshot()?.key).toBe(52);
  model.dispose();
});

it('tracks both free axes between marks without creating a tooltip', () => {
  const model = new CartesianChartModel({ ...options(), showCrosshair: true, showCrosshairLabels: true,
    crosshair: { snap: false }, interaction: { mode: 'nearest', hitRadius: 0 } });
  model.renderBase(createContext(), 640, 320);
  const ctx = createContext();
  expect(model.setPointer(310, 112)).toBe(true);
  expect(model.getTooltipDatumSnapshot()).toBeNull();
  model.renderInteraction(ctx, 640, 320);
  expect(vi.mocked(ctx.drawLine).mock.calls.map(call => call.slice(0, 2))).toEqual([
    [310, expect.any(Number)], [expect.any(Number), 112],
  ]);
  expect(ctx.drawText).toHaveBeenCalledTimes(2);
});
