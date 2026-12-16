/** Paints chart panes, axes, and series into the Cartesian canvas. */

import {
  type ChartTween, motionMarkLimit, HoverMotion, canvasColors, defaultChartMetrics, defaultMarkRadius, presentationOf, type ChartTooltipDatumSnapshot, type RenderContext,
} from '@fae-suite/charts-core';
import { drawCartesianOhlc } from './CartesianOhlc.js';
import { drawCartesianCrosshair } from './CartesianCrosshair.js';
import {
  createCartesianLayout,
  drawCartesianAxes,
  drawCartesianMarkerLines,
  drawCartesianPointLabels,
  type CartesianLayout,
  type CartesianViewDomains,
} from './CartesianAxes.js';
import {
  findNumericRange, isValueValidForScale, prepareCartesianSeries,
  type NormalizedCartesianSeries,
  type PreparedCartesianSeries,
} from './CartesianData.js';
import { defaultCartesianChartStyle } from './CartesianDefaults.js';
import { CartesianBarLayout, barBaseline, drawCartesianBars } from './CartesianBars.js';
import { CartesianLines } from './CartesianLines.js';
import {
  geometryInputs,
  latestVisibleX,
  layoutInputs,
  retainViewDomains,
  sameInputs,
} from './CartesianRenderInputs.js';
import type { CartesianChartOptions, CartesianChartStyle, CartesianTooltipDatum } from './CartesianTypes.js';
export type { CartesianLayout } from './CartesianAxes.js';

/** Retained rendering state, isolated from interaction and tooltip behavior. */
export class CartesianChartRenderer {
  private readonly lines = new CartesianLines();
  private readonly bars = new CartesianBarLayout();
  private style: CartesianChartStyle;
  private theme: Partial<CartesianChartStyle> = {};
  private layout: CartesianLayout | null = null;
  private seriesById: Map<string, PreparedCartesianSeries>;
  private series: PreparedCartesianSeries[];
  private checkBoundLayout = false;
  private revision = 0;
  private viewDomains: CartesianViewDomains = {};
  private layoutDirty = true;
  private panning = false;
  public alignAxes?: (left: number, right: number) => { left: number; right: number };
  public invalidateLayout() { this.layoutDirty = true; }
  private layoutInputs: readonly unknown[];
  private geometryInputs = new Map<string, readonly unknown[]>();
  private seriesRevisions = new Map<string, number>();

  public constructor(
    private options: CartesianChartOptions,
    series: readonly NormalizedCartesianSeries[],
    private readonly markRadius = () => defaultMarkRadius,
    private readonly labelRadius = markRadius,
    private readonly axisBadgesOnOverlay = false,
  ) {
    this.series = series.map(prepareCartesianSeries);
    this.style = { ...defaultCartesianChartStyle, ...this.theme, ...options.style };
    this.seriesById = new Map(this.series.map((item) => [item.id, item]));
    this.layoutInputs = layoutInputs(options, this.series, this.style);
    for (const item of series) this.geometryInputs.set(item.id, geometryInputs([item]));
  }

  public setOptions(options: CartesianChartOptions, inputSeries: readonly NormalizedCartesianSeries[]): void {
    this.capture = true;
    this.animated = undefined;
    this.motion.reset();
    const series = inputSeries.map(prepareCartesianSeries);
    let followedData = false;
    if (options.xAxis?.followLatest && this.viewDomains.x) {
      const previousLatest = latestVisibleX(this.series);
      const nextLatest = latestVisibleX(series);
      if (previousLatest !== null && nextLatest !== null && nextLatest > previousLatest) {
        const delta = nextLatest - previousLatest;
        followedData = true;
        this.viewDomains = {
          ...this.viewDomains,
          x: {
            min: this.viewDomains.x.min + delta,
            max: this.viewDomains.x.max + delta,
          },
        };
      }
    }
    const retainedDomains = retainViewDomains(this.viewDomains, this.options, options);
    if (retainedDomains !== this.viewDomains) {
      this.viewDomains = retainedDomains;
      this.layoutDirty = true;
    }
    this.options = options;
    this.series = series;
    if (!series.length) this.shown = undefined;
    this.seriesById = new Map(series.map((item) => [item.id, item]));
    this.style = { ...defaultCartesianChartStyle, ...this.theme, ...options.style };
    const nextLayoutInputs = layoutInputs(options, series, this.style);
    const layoutChanged = followedData || !sameInputs(this.layoutInputs, nextLayoutInputs);
    if (layoutChanged) {
      this.lines.clear();
      this.revision += 1;
    }
    this.layoutDirty ||= layoutChanged;
    this.layoutInputs = nextLayoutInputs;
    this.checkBoundLayout = false;
    this.bars.clear();
    const ids = new Set(series.map((item) => item.id));
    for (const id of this.geometryInputs.keys())
      if (!ids.has(id)) {
        this.geometryInputs.delete(id);
        this.seriesRevisions.delete(id);
        this.lines.forget(id);
      }
    for (const item of series) {
      const inputs = geometryInputs([item]);
      if (!sameInputs(this.geometryInputs.get(item.id) ?? [], inputs)) {
        this.lines.forget(item.id);
        this.seriesRevisions.set(item.id, (this.seriesRevisions.get(item.id) ?? 0) + 1);
      }
      this.geometryInputs.set(item.id, inputs);
    }
  }

  public replaceSeriesData(options: CartesianChartOptions, index: number, item: PreparedCartesianSeries): void {
    if (this.series[index]?.id !== item.id) throw new Error('The bound series identity changed.');
    if (options.xAxis?.followLatest && this.viewDomains.x) {
      const next = this.series.slice();
      next[index] = item;
      this.setOptions(options, next);
      return;
    }
    this.options = options;
    this.capture = true;
    this.animated = undefined;
    this.series[index] = item;
    this.seriesById.set(item.id, item);
    this.geometryInputs.set(item.id, geometryInputs([item]));
    this.seriesRevisions.set(item.id, (this.seriesRevisions.get(item.id) ?? 0) + 1);
    this.lines.forget(item.id);
    if (item.type === 'bar' || item.ohlc) this.bars.clear();
    this.checkBoundLayout = true;
  }

  public getLayout(): CartesianLayout | null {
    return this.layout;
  }

  public setTheme(theme: Partial<CartesianChartStyle>): void {
    this.theme = theme;
    this.style = { ...defaultCartesianChartStyle, ...theme, ...this.options.style };
    this.layoutInputs = layoutInputs(this.options, this.series, this.style);
    this.layoutDirty = true;
    this.revision++;
  }

  public setPanning(active: boolean): void {
    this.panning = active;
    if (!active) this.invalidateLayout();
  }

  public setViewDomains(requested: CartesianViewDomains): void {
    const viewDomains = retainViewDomains(requested, this.options, this.options);
    this.viewDomains = viewDomains;
    if (viewDomains.x) this.layout?.xScale.setDomain(viewDomains.x.min, viewDomains.x.max);
    if (viewDomains.y) this.layout?.yScale.setDomain(viewDomains.y.min, viewDomains.y.max);
    if (viewDomains.yRight) this.layout?.yScaleRight?.setDomain(viewDomains.yRight.min, viewDomains.yRight.max);
    this.layoutDirty = true;
    this.lines.clear();
    this.revision += 1;
  }

  public resetViewDomains(): void {
    this.setViewDomains({});
  }

  public updateViewDomains(viewDomains: CartesianViewDomains): void {
    this.setViewDomains({ ...this.viewDomains, ...viewDomains });
  }

  private readonly motion = new HoverMotion<ChartTooltipDatumSnapshot>();
  private readonly volumeMaximum = new WeakMap<PreparedCartesianSeries, number>();

  private shown?: PreparedCartesianSeries[];
  private capture = true;
  private animated?: PreparedCartesianSeries[];
  public get visibleSeries() { return this.animated ?? this.series; }

  public prepareUpdate(tween: ChartTween) {
    if (!this.shown) return;
    const previous = new Map(this.shown.map(item => [item.id, item]));
    const series = this.series.map(item => {
      const old = previous.get(item.id);
      if (!old || old.type !== item.type) return item;
      const yValues = item.yValues.slice();
      const ohlc = item.ohlc?.map(row => ({ ...row }));
      let j = 0;
      for (let i = 0; i < item.xValues.length; i++) {
        const x = item.xValues[i]!;
        while (j < old.xValues.length && old.xValues[j]! < x) j++;
        const match = old.xValues[j] === x;
        const prior = match ? j++ : -1;
        const start = match ? old.yValues[prior] : item.type === 'bar' ? 0 : yValues[i - 1];
        tween.number(start, yValues[i], n => { yValues[i] = n; });
        const candle = ohlc?.[i], before = old.ohlc?.[prior];
        if (candle) for (const key of ['open', 'high', 'low', 'close', 'volume'] as const) {
          tween.number(before ? before[key] : key === 'volume' ? 0 : candle.open, candle[key], n => { candle[key] = n; });
        }
      }
      return { ...item, yValues, ohlc, numericIndex: undefined };
    });
    return (ctx: RenderContext, width: number, height: number) => {
      this.renderBase(ctx, width, height, null, 1, series);
      this.lines.clear();
    };
  }

  public renderBase(
    context: RenderContext,
    width: number,
    height: number,
    hover: ChartTooltipDatumSnapshot | null = null,
    progress = 1,
    series = this.series,
  ): void {
    this.animated = series === this.series ? undefined : series;
    if (this.animated) this.shown = series;
    else if (this.capture && progress === 1) {
      this.capture = false;
      const small = series.reduce((n, item) => n + item.xValues.length, 0) < motionMarkLimit;
      this.shown = small ? series.map(item => ({
        ...item, xValues: item.xValues.slice(), yValues: item.yValues.slice(), ohlc: item.ohlc?.slice(),
      })) : undefined;
    }
    if (!this.animated) this.motion.reset();
    if (this.checkBoundLayout) {
      const inputs = layoutInputs(this.options, this.series, this.style);
      if (!sameInputs(this.layoutInputs, inputs)) {
        this.layoutDirty = true;
        this.revision++;
      }
      this.layoutInputs = inputs;
      this.checkBoundLayout = false;
    }
    const previous = this.layout;
    const sameSize = previous?.width === width && previous.height === height;
    const minimumGutters = this.panning && sameSize
      ? { left: previous.left, right: width - previous.right }
      : undefined;
    const layout = !this.layoutDirty && sameSize
      ? previous
      : createCartesianLayout(this.options, this.series, this.style, this.viewDomains, context,
        width, height, this.alignAxes, minimumGutters);
    if (this.layout !== layout) {
      this.layout = layout;
      this.layoutDirty = false;
      this.lines.clear();
    }
    context.clear(this.style.backgroundColor);
    drawCartesianAxes(this.options, this.style, context, layout);
    if (layout.axisOnly || progress <= 0) return;
    context.save();
    try {
      context.clipRect(layout.left, layout.top, layout.right - layout.left, layout.bottom - layout.top);
      this.paintLayer(context, layout, this.options.paintBackground);
      const hoverData = hover?.data as CartesianTooltipDatum | undefined;
      const hoverValues = hoverData?.values ?? [];
      const drawSeries = () => {
        for (const item of series) {
          const hoveredX = (item.type === 'bar' || item.ohlc) && (!hoverData?.hoveredId || hoverData.hoveredId === item.id)
            ? hoverValues.find((value) => value.id === item.id)?.x : undefined;
          const trace = progress < 1 && !item.ohlc && item.type !== 'bar';
          if (trace) {
            context.save();
            context.clipRect(layout.left, layout.top, progress * (layout.right - layout.left), layout.bottom - layout.top);
          }
          this.drawSeries(context, layout, item, hoveredX, progress, series);
          if (trace) context.restore();
        }
      };
      const simple = progress === 1 && context.batchLineStrokes && this.series.length >= 8 && !this.options.showLinePoints &&
        this.series.every(item => item.visible === false || ((!item.type || item.type === 'line') && !item.ohlc &&
          !item.paint && item.detail !== 'exact' && !item.area && (!item.points || item.points.visible === false)));
      if (!(simple && context.batchLineStrokes?.(drawSeries) === true)) drawSeries();
      this.paintLayer(context, layout, this.options.paintOverlay);
      drawCartesianMarkerLines(this.options, this.lastVisibleValue, this.style, context, layout, 'lines');
    } finally {
      context.restore();
    }
    drawCartesianMarkerLines(this.options, this.lastVisibleValue, this.style, context, layout, 'plot-labels');
    if (!this.axisBadgesOnOverlay) this.renderStaticInteraction(context);
    drawCartesianPointLabels(this.options, this.style, context, layout);
  }

  public renderInteraction(
    context: RenderContext,
    width: number,
    height: number,
    hover: ChartTooltipDatumSnapshot | null,
    pointerY?: number,
    animate = false,
    pointerX?: number,
  ): boolean {
    const layout = this.layout;
    if (!layout || layout.width !== width || layout.height !== height) return false;
    if (layout.axisOnly) {
      if (hover) drawCartesianCrosshair(context, layout, this.options, this.style, hover.anchor.x,
        layout.top, hover.key, this.labelRadius(), false);
      return false;
    }
    const active = this.motion.draw(context, hover?.key ?? null, hover,
      animate ? presentationOf(this.style.metrics).animationUpdateDuration : 0, item => {
        context.save();
        try {
          context.clipRect(layout.left, layout.top, layout.right - layout.left, layout.bottom - layout.top);
          this.drawHover(context, layout, item.data as CartesianTooltipDatum);
        } finally { context.restore(); }
      });
    if (!hover) {
      if (pointerX !== undefined && pointerY !== undefined)
        drawCartesianCrosshair(context, layout, this.options, this.style, pointerX, pointerY,
          layout.xScale.fromPixel(pointerX), this.labelRadius(), false);
      if (this.axisBadgesOnOverlay) this.renderStaticInteraction(context);
      return active;
    }
    const datum = hover.data as CartesianTooltipDatum;
    const selected = datum.values.find((value) => value.id === (datum.anchorId ?? datum.hoveredId))
      ?? datum.values.find((value) => value.x === hover.key);
    const series = selected && this.seriesById.get(selected.id);
    const onRightAxis = series?.yAxis === 'right';
    const snap = series && !series.ohlc && series.type !== 'bar' && this.options.crosshair?.snap !== false;
    const free = this.options.crosshair?.snap === false && pointerX !== undefined;
    const badges = drawCartesianCrosshair(context, layout, this.options, this.style, free ? pointerX : hover.anchor.x,
      snap ? hover.anchor.y : pointerY ?? hover.anchor.y, free ? layout.xScale.fromPixel(pointerX) : hover.key, this.labelRadius(), onRightAxis);
    if (this.axisBadgesOnOverlay)
      drawCartesianMarkerLines(this.options, this.lastVisibleValue, this.style, context, layout, 'axis-badges', this.labelRadius(), badges);
    return active;
  }

  private drawHover(context: RenderContext, layout: CartesianLayout, datum: CartesianTooltipDatum) {
    for (const value of datum.values) {
      const series = this.animated?.find(item => item.id === value.id) ?? this.seriesById.get(value.id);
      if (series?.type === 'bar' || series?.ohlc) {
        if (this.axisBadgesOnOverlay && (!datum.hoveredId || datum.hoveredId === series.id))
          this.drawSeries(context, layout, series, value.x, 1, this.visibleSeries);
        continue;
      }
      const pointStyle = series?.points;
      const hoverStyle = pointStyle?.hover;
      const hoverVisible = hoverStyle?.visible ?? this.options.showHoverPoints ?? pointStyle?.visible !== false;
      if (!hoverVisible) continue;
      const x = layout.xScale.toPixel(value.x);
      const scale = series?.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
      const y = scale?.toPixel(value.y);
      if (y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      context.drawCircle(x, y, Math.max(1, hoverStyle?.radius ?? (pointStyle?.radius ?? (this.style.metrics ?? defaultChartMetrics).pointRadius) + presentationOf(this.style.metrics).pointHoverGrowth), {
        fillColor: hoverStyle?.fillColor ?? value.color,
        strokeColor: hoverStyle?.strokeColor ?? this.style.backgroundColor,
        strokeWidth: hoverStyle?.strokeWidth ?? (this.style.metrics ?? defaultChartMetrics).axisStrokeWidth,
      });
    }
  }

  public renderStaticInteraction(context: RenderContext): void {
    if (this.layout) drawCartesianMarkerLines(this.options, this.lastVisibleValue, this.style, context, this.layout, 'axis-badges', this.labelRadius());
  }

  private readonly lastVisibleValue = (id: string, layout: CartesianLayout) => {
    const item = this.animated?.find(item => item.id === id) ?? this.seriesById.get(id);
    if (!item || item.visible === false) return;
    const scale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (!scale) return;
    const { width, offset } = item.ohlc || item.type === 'bar'
      ? this.bars.placement(layout, item, this.series, this.style.metrics) : { width: 0, offset: 0 };
    const { start, end } = findNumericRange(item.xValues,
      layout.xScale.fromPixel(layout.left - offset - width / 2),
      layout.xScale.fromPixel(layout.right - offset + width / 2));
    for (let index = end - 1; index >= start; index--) {
      const value = item.yValues[index]!;
      const bar = item.ohlc?.[index];
      if (!isValueValidForScale(value, scale.type) || (bar && scale.type === 'log' && bar.low <= 0)) continue;
      const color = !bar ? item.color : bar.close >= bar.open
        ? item.upColor ?? item.color : item.downColor ?? canvasColors.negative;
      return { value, color, scale };
    }
    return undefined;
  };

  private paintLayer(context: RenderContext, layout: CartesianLayout, paint: CartesianChartOptions['paintOverlay']) {
    if (!paint) return;
    context.save();
    try {
      paint({ context, layout, style: this.style, metrics: this.style.metrics ?? defaultChartMetrics, radius: this.markRadius() });
    } finally { context.restore(); }
  }

  private drawSeries(
    context: RenderContext,
    layout: CartesianLayout,
    item: PreparedCartesianSeries,
    hoveredX?: number,
    progress = 1,
    series = this.series,
  ): void {
    if (item.visible === false || item.xValues.length === 0) return;
    const yScale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
    if (!yScale) return;
    if (item.ohlc && (item.type === 'candlestick' || item.type === 'ohlc')) {
      const maximum = drawCartesianOhlc(
        context,
        layout,
        yScale,
        item,
        item.type,
        item.ohlc,
        this.bars.placement(layout, item, series, this.style.metrics).width,
        this.markRadius(),
        hoveredX,
        this.style.backgroundColor,
        this.style.metrics,
        this.axisBadgesOnOverlay,
        hoveredX === undefined || !this.axisBadgesOnOverlay ? undefined : this.volumeMaximum.get(item), progress,
      );
      if (hoveredX === undefined && item.volume) this.volumeMaximum.set(item, maximum);
      return;
    }
    if (item.type === 'bar') {
      drawCartesianBars(context, layout, yScale, item, this.bars.placement(layout, item, series, this.style.metrics), hoveredX,
        this.markRadius(), this.style.backgroundColor, this.style.metrics, this.axisBadgesOnOverlay, progress);
      return;
    }
    const paint = item.paint;
    if (paint) {
      const { min, max } = layout.xScale.getDomain();
      const range = findNumericRange(item.xValues, min, max);
      this.paintLayer(context, layout, frame => paint({ ...frame, ...range, yScale, color: item.color,
        xValues: item.xValues, yValues: item.yValues }));
      return;
    }
    const seriesRevision = this.seriesRevisions.get(item.id) ?? 0;
    this.lines.draw(
      context,
      layout,
      yScale,
      item,
      `${this.revision}.${seriesRevision}`,
      seriesRevision,
      this.options.showLinePoints === true,
      this.style.metrics,
    );
  }

  /** Pixel placement of a bar series: horizontal center offset and body width. */
  public getBarPlacement(id: string): { offset: number; width: number; baseline: number } | null {
    const item = this.seriesById.get(id);
    const layout = this.layout;
    const yScale = item?.yAxis === 'right' ? layout?.yScaleRight : layout?.yScale;
    if (!item || (item.type !== 'bar' && !item.ohlc) || !layout || !yScale) return null;
    return { ...this.bars.placement(layout, item, this.series, this.style.metrics), baseline: barBaseline(yScale) };
  }
}
