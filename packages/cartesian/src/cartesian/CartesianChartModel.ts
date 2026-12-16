/** Tracks series, panes, and scales so chart rendering and interaction share the same state. */

import { motionMarkLimit, type ChartReveal, type ChartTween } from '@fae-suite/charts-core';
import {
  type ChartTooltipContext, type ChartTooltipDatumSnapshot, type ChartTooltipOptions, type ChartTooltipSource,
  type RenderContext, LocaleSignal, NumericSeriesIndex, onlyLocaleChanged, requiredAt, resolveNumericDomain,
  ViewportSignal, type NumericSeriesSource, type DataSource, SeriesBindings, regionDomains, domainFromPixels, zoomDomain,
  sampleOverview, type ChartRegion, type SelectionVisitor,
} from '@fae-suite/charts-core';
import { OhlcSeriesBinding } from './OhlcSeriesBinding.js';
import type { CartesianViewDomains } from './CartesianAxes.js';
import { CartesianChartRenderer } from './CartesianChartRenderer.js';
import {
  findNumericRange,
  isValueValidForScale,
  normalizeCartesianSeries,
  summaryValues,
  type CartesianNormalizationEntry,
  type PreparedCartesianSeries,
} from './CartesianData.js';
import { hitTestAxis, hitTestNearest } from './CartesianHitTest.js';
import type { CartesianChartOptions, CartesianChartStyle, CartesianLineSeries, CartesianTooltipDatum, OhlcPoint } from './CartesianTypes.js';
import { isOhlcSeries } from './CartesianTypes.js';
import { normalizationCache, retainOptions, retainSeries, samePreparedSeries } from './CartesianSeriesSnapshot.js';
import { cartesianTooltip } from './tooltipContent.js';

type CrosshairListener = {
  move?: (x: number, y: number) => void;
  leave?: () => void;
  data?: () => void;
};

export class CartesianChartModel implements ChartTooltipSource {
  private readonly localeSignal = new LocaleSignal();
  public subscribeLocale = this.localeSignal.subscribe;
  public getLocale() {
    return this.options.locale;
  }
  public getLocaleMessages() {
    return this.options.messages;
  }
  public getDefaultTooltipContent(context: ChartTooltipContext, options: ChartTooltipOptions) {
    return cartesianTooltip(context, this.options, options);
  }
  private readonly viewportSignal = new ViewportSignal();
  private readonly rangeSignal = new ViewportSignal();
  public subscribeViewport = this.viewportSignal.subscribe;
  public subscribeRange(listener: () => void) {
    const stopViewport = this.subscribeViewport(listener), stopData = this.rangeSignal.subscribe(listener);
    return () => { stopViewport(); stopData(); };
  }
  public getViewport() {
    return this.getVisibleDomains();
  }
  private series: PreparedCartesianSeries[];
  private readonly renderer: CartesianChartRenderer;
  private hover: ChartTooltipDatumSnapshot | null = null;
  private cursorKey: number | null = null;
  private refreshSelection = false;
  private pointer: { x: number; y: number } | null = null;
  private readonly listeners = new Set<CrosshairListener>();
  private options: CartesianChartOptions;
  private normalizationCache = new Map<string, CartesianNormalizationEntry>();
  private inputSeries = new WeakSet<object>();
  private readonly sources = new SeriesBindings();
  private overview?: { values: Float64Array; revision: PreparedCartesianSeries['dataRevision']; samples: number[] };

  public constructor(options: CartesianChartOptions, markRadius?: () => number, labelRadius?: () => number, private readonly axisBadgesOnOverlay = false) {
    this.series = normalizeCartesianSeries(options.series);
    this.inputSeries = new WeakSet([options.series]);
    this.normalizationCache = normalizationCache(options, this.series);
    this.options = retainOptions(options, this.series);
    this.renderer = new CartesianChartRenderer(this.options, this.series, markRadius, labelRadius, axisBadgesOnOverlay);
  }

  public setOptions(options: CartesianChartOptions): void {
    // Prepare first so invalid replacement data leaves the previous model usable.
    const series = normalizeCartesianSeries(options.series, this.normalizationCache);
    // A locale switch may arrive alongside in-place data or metadata changes.
    // Preserve live interaction only after checking the prepared snapshot.
    if (
      this.inputSeries.has(options.series) &&
      onlyLocaleChanged({ ...this.options, series: options.series }, options) &&
      samePreparedSeries(this.series, series)
    ) {
      this.options = { ...options, series: this.options.series };
      this.renderer.setOptions(this.options, this.series);
      this.localeSignal.notify();
      return;
    }
    this.sources.clear();
    this.revision++;
    this.series = series;
    this.inputSeries = new WeakSet([options.series]);
    this.normalizationCache = normalizationCache(options, this.series);
    this.options = retainOptions(options, this.series);
    this.renderer.setOptions(this.options, this.series);
    this.rangeSignal.notify();
    this.clearPointer();
  }

  /** Update presentation/axes without copying or re-reading existing data. */
  public updateOptions(options: Partial<Omit<CartesianChartOptions, 'series'>>): void {
    if ('series' in options) throw new Error('Use setOptions to replace Cartesian series data.');
    const next = { ...this.options, ...options };
    const localeOnly = onlyLocaleChanged(this.options, next);
    this.options = next;
    this.renderer.setOptions(this.options, this.series);
    if (localeOnly) this.localeSignal.notify();
    else {
      this.rangeSignal.notify();
      this.clearPointer();
    }
  }

  /** Patch one series' appearance while retaining its current numeric snapshot. */
  public updateSeriesOptions(
    id: string,
    options: Partial<Omit<CartesianLineSeries, 'id' | 'data' | 'numericData' | 'dataRevision'>>,
  ): void {
    if ('id' in options || 'data' in options || 'numericData' in options || 'dataRevision' in options) {
      throw new Error('Use setOptions to replace Cartesian series identity or data.');
    }
    const target = this.series.find((item) => item.id === id);
    if (!target) throw new Error(`Unknown Cartesian series: ${id}`);
    if (target.ohlc && options.type !== undefined) throw new Error('Use setOptions to change the price series type.');
    this.series = this.series.map((item) => (item.id === id ? { ...item, ...options } : item));
    this.options = {
      ...this.options,
      series: this.options.series.map((item) =>
        item.id !== id ? item : isOhlcSeries(item) ? { ...item, ...options, type: item.type } : { ...item, ...options },
      ),
    };
    this.renderer.setOptions(this.options, this.series);
    this.rangeSignal.notify();
    this.clearPointer();
  }

  public setSeriesVisibility(visibility: ReadonlyMap<string, boolean>): void {
    let changed = false;
    const apply = <T extends { id: string; visible?: boolean }>(item: T): T => {
      const visible = visibility.get(item.id);
      if (visible === undefined || visible === (item.visible !== false)) return item;
      changed = true;
      return { ...item, visible };
    };
    const series = this.series.map(apply);
    if (!changed) return;
    this.series = series;
    this.options = { ...this.options, series: this.options.series.map(apply) };
    this.renderer.setOptions(this.options, series);
    this.rangeSignal.notify();
    this.clearPointer();
  }

  /** Bind one independent numeric timeline. Publication does not schedule drawing. */
  public bindNumericSeries(id: string, source: NumericSeriesSource, invalidate?: () => void): () => void {
    if (!this.series.some((item) => item.id === id)) throw new Error(`Unknown Cartesian series: ${id}`);
    const numericIndex = new NumericSeriesIndex();
    const publish = () => {
      const index = this.series.findIndex((item) => item.id === id);
      if (index < 0) return;
      const item = requiredAt(this.options.series, index);
      if (isOhlcSeries(item)) throw new Error('Use setOptions to supply OHLC observations.');
      const { numericData: _old, data: _data, ...metadata } = item;
      const snapshot = source.getSnapshot();
      const prepared: PreparedCartesianSeries = {
        ...metadata,
        ...numericIndex.update(snapshot),
        ...numericIndex.summary,
        numericIndex,
        dataRevision: snapshot.revision,
      };
      this.replaceBoundSeries(index, prepared);
    };
    return this.sources.bind(id, source, publish, invalidate);
  }

  public bindOhlcSeries(id: string, source: DataSource<OhlcPoint>, invalidate?: () => void): () => void {
    const binding = new OhlcSeriesBinding();
    const publish = () => {
      const index = this.options.series.findIndex(item => item.id === id);
      const item = this.options.series[index];
      if (!item || !isOhlcSeries(item)) throw new Error('An OHLC source requires a candlestick or OHLC series.');
      const snapshot = source.getSnapshot();
      const prepared = binding.update(item, snapshot);
      this.replaceBoundSeries(index, prepared);
    };
    return this.sources.bind(id, source, publish, invalidate);
  }

  private replaceBoundSeries(index: number, prepared: PreparedCartesianSeries): void {
    this.series = this.series.slice();
    this.revision++;
    this.series[index] = prepared;
    const series = this.options.series.slice();
    series[index] = retainSeries({ ...series[index]!, dataRevision: prepared.dataRevision }, prepared);
    this.options = { ...this.options, series };
    this.normalizationCache.delete(prepared.id);
    this.renderer.replaceSeriesData(this.options, index, prepared);
    this.rangeSignal.notify();
    if (this.hover) {
      this.refreshSelection = true;
      if (this.cursorKey !== null) this.restoreCursor();
    }
  }

  /** The model owns subscriptions and normalized data; external sources remain caller-owned. */
  public dispose(): void {
    this.sources.clear();
    this.overview = undefined;
    this.clearPointer();
    this.listeners.clear();
    this.viewportSignal.clear();
    this.rangeSignal.clear();
    this.localeSignal.clear();
    this.setOptions({ series: [] });
  }

  public subscribeCrosshair(listener: CrosshairListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getTooltipDatumSnapshot(): ChartTooltipDatumSnapshot | null {
    return this.hover;
  }

  /** Stable identity used by hosts to invalidate the base only when a bar
   * selection changes. Line/scatter hover remains interaction-plane only. */
  public getHoveredBarKey(): string | null {
    if (!this.hover) return null;
    const datum = this.hover.data as CartesianTooltipDatum;
    const keys: string[] = [];
    for (const value of datum.values) {
      if (datum.hoveredId && datum.hoveredId !== value.id) continue;
      const item = this.series.find((series) => series.id === value.id);
      if (item?.type === 'bar' || item?.ohlc) keys.push(`${value.id}:${value.x}`);
    }
    return keys.length > 0 ? keys.join('|') : null;
  }

  public setPointer(x: number, y: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(x) || !Number.isFinite(y) || x < layout.left || x > layout.right || y < layout.top || y > layout.bottom) {
      return this.clearPointer();
    }
    const interaction = this.options.interaction;
    const hit =
      interaction?.mode === 'nearest'
        ? hitTestNearest(this.renderer.visibleSeries, layout, this.renderer, x, y, interaction.hitRadius)
        : hitTestAxis(this.renderer.visibleSeries, layout, x, y, this.renderer);
    if (!hit) {
      const cleared = this.clearPointer();
      if (!(this.options.showCrosshair ?? this.options.showCrosshairLabels)) return cleared;
      this.pointer = { x, y };
      return true;
    }
    this.cursorKey = null;
    this.pointer = { x, y };
    this.hover = hit;
    for (const listener of this.listeners) listener.move?.(x, y);
    return true;
  }

  public readDataCursor(direction: 'previous' | 'next' | 'first' | 'last'): string | null {
    if (!this.moveDataCursor(direction)) return null;
    const datum = this.getTooltipDatumSnapshot();
    if (!datum) return null;
    const content = this.getDefaultTooltipContent(
      { datum, anchor: datum.anchor, pointer: datum.anchor, time: datum.key }, { locale: this.getLocale() },
    );
    return content ? [content.title, ...content.rows.map(row => row.name + ' ' + row.value)].join(', ') : null;
  }

  public moveDataCursor(direction: 'previous' | 'next' | 'first' | 'last'): boolean {
    const layout = this.renderer.getLayout();
    if (!layout) return false;
    const { min, max } = layout.xScale.getDomain();
    const forward = direction === 'next' || direction === 'first';
    const cursor = direction === 'first' || direction === 'last' ? undefined : this.hover?.key;
    let target: number | undefined;
    for (const item of this.series) {
      if (item.visible === false || item.includeInTooltip === false) continue;
      const scale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
      if (!scale) continue;
      const visible = findNumericRange(item.xValues, min, max);
      const at = cursor === undefined ? undefined : findNumericRange(item.xValues, cursor, cursor);
      let i = forward ? Math.max(visible.start, at?.end ?? 0) : Math.min(visible.end, at?.start ?? visible.end) - 1;
      while (i >= visible.start && i < visible.end) {
        const x = requiredAt(item.xValues, i);
        const y = item.ohlc?.[i]?.low ?? requiredAt(item.yValues, i);
        if (isValueValidForScale(y, scale.type)) {
          if (target === undefined || (forward ? x < target : x > target)) target = x;
          break;
        }
        i += forward ? 1 : -1;
      }
    }
    return target !== undefined && this.setDataCursorAt(target);
  }

  public setDataCursorAt(value: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(value)) return this.clearPointer();
    const { min, max } = layout.xScale.getDomain();
    if (value < min || value > max) return this.clearPointer();
    const hit = hitTestAxis(this.series, layout, layout.xScale.toPixel(value), layout.top);
    if (!hit) return false;
    this.hover = hit;
    this.cursorKey = hit.key;
    this.pointer = hit.anchor;
    for (const listener of this.listeners) listener.move?.(hit.anchor.x, hit.anchor.y);
    return true;
  }

  private restoreCursor(): void {
    const key = this.cursorKey;
    const layout = this.renderer.getLayout();
    if (!layout || key === null) return;
    const domain = layout.xScale.getDomain();
    const hit = hitTestAxis(this.series, layout, layout.xScale.toPixel(key), layout.top);
    if (key < domain.min || key > domain.max || hit?.key !== key) {
      this.clearPointer();
      return;
    }
    this.hover = hit;
    this.pointer = hit.anchor;
  }

  public clearPointer(): boolean {
    this.cursorKey = null;
    this.refreshSelection = false;
    if (!this.pointer && !this.hover) return false;
    this.pointer = null;
    this.hover = null;
    for (const listener of this.listeners) listener.leave?.();
    return true;
  }

  public panHorizontal(deltaX: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(deltaX)) return false;
    const x = domainFromPixels(layout.xScale, layout.left - deltaX, layout.right - deltaX);
    this.setInteractionDomains({ x });
    return true;
  }

  public panVertical(deltaY: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(deltaY)) return false;
    const y = domainFromPixels(layout.yScale, layout.bottom - deltaY, layout.top - deltaY);
    const yRight = layout.yScaleRight
      ? domainFromPixels(layout.yScaleRight, layout.bottom - deltaY, layout.top - deltaY)
      : undefined;
    this.setInteractionDomains({ y, yRight });
    return true;
  }

  public zoomHorizontalAt(x: number, scale: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(x) || !Number.isFinite(scale)) return false;
    const factor = 1 / Math.max(0.1, 1 + scale / 10);
    const xDomain = zoomDomain(layout.xScale, layout.xScale.fromPixel(x), factor);
    this.setInteractionDomains({ x: xDomain });
    return true;
  }

  public zoomVerticalAt(y: number, scale: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(y) || !Number.isFinite(scale)) return false;
    const factor = 1 / Math.max(0.1, 1 + scale);
    const next = {
      y: zoomDomain(layout.yScale, layout.yScale.fromPixel(y), factor),
      yRight: layout.yScaleRight ? zoomDomain(layout.yScaleRight, layout.yScaleRight.fromPixel(y), factor) : undefined,
    };
    this.setInteractionDomains(next);
    return true;
  }

  public alignAxes(align: CartesianChartRenderer['alignAxes']) {
    this.renderer.alignAxes = align;
    this.renderer.invalidateLayout();
  }

  public getTooltipBounds() { return this.renderer.getLayout(); }

  public getInteractionLayout() {
    const layout = this.renderer.getLayout();
    if (!layout) return null;
    return {
      width: layout.width,
      height: layout.height,
      left: layout.left,
      right: layout.right,
      top: layout.top,
      bottom: layout.bottom,
      x: layout.xScale.getDomain(),
      xType: layout.xScale.type,
      y: layout.yScale.getDomain(),
      yType: layout.yScale.type,
      yRight: layout.yScaleRight?.getDomain() ?? null,
      yRightType: layout.yScaleRight?.type ?? null,
      xAxisPosition: layout.xAxisPosition,
      yAxisPosition: layout.yAxisPosition,
      xReversed: this.options.xAxis?.reverse === true,
      yReversed: this.options.yAxis?.reverse === true,
      yRightReversed: this.options.yAxisRight?.reverse === true,
    };
  }

  public getRangeOverview() {
    const layout = this.renderer.getLayout();
    if (!layout) return null;
    const items = this.series.filter(item => item.visible !== false && item.xValues.length);
    const first = items[0];
    if (!first) return null;
    if (this.overview?.values !== first.yValues || this.overview.revision !== first.dataRevision) this.overview = {
      values: first.yValues, revision: first.dataRevision, samples: sampleOverview(first.yValues.length, index => first.yValues[index]!),
    };
    const type = layout.xScale.type;
    const domain = resolveNumericDomain(items.flatMap(item => [...summaryValues(item.xSummary, type)]), { padding: 0, type });
    return { domain, visible: layout.xScale.getDomain(), logarithmic: type === 'log', reversed: this.options.xAxis?.reverse, overview: this.overview.samples };
  }

  public zoomToRegion(region: ChartRegion) {
    const layout = this.renderer.getLayout();
    if (!layout) return;
    this.setInteractionDomains(regionDomains(region, layout.xScale, layout.yScale, layout.yScaleRight ?? undefined));
  }

  public visitSelection(region: ChartRegion, visitor: SelectionVisitor) {
    const layout = this.renderer.getLayout();
    if (!layout) return;
    for (const item of this.series) {
      const scale = item.yAxis === 'right' ? layout.yScaleRight : layout.yScale;
      if (item.visible === false || !scale) continue;
      const placement = this.renderer.getBarPlacement(item.id);
      const offset = placement?.offset ?? 0;
      const first = layout.xScale.fromPixel(region.left - offset), last = layout.xScale.fromPixel(region.right - offset);
      const { start, end } = findNumericRange(item.xValues, first, last);
      for (let index = start; index < end; index++) {
        const x = item.xValues[index]!, y = item.yValues[index]!;
        const bar = item.ohlc?.[index];
        const anchorY = bar ? (scale.toPixel(bar.open) + scale.toPixel(bar.close)) / 2 :
          placement ? (scale.toPixel(y) + placement.baseline) / 2 : scale.toPixel(y);
        if (Number.isFinite(anchorY) && anchorY >= region.top && anchorY <= region.bottom)
          visitor(layout.xScale.toPixel(x) + offset, anchorY, item.id, index, bar ? { ...bar } : { x, y });
      }
    }
  }

  public setPanning(active: boolean): void {
    this.renderer.setPanning(active);
  }

  public setInteractionDomains(domains: CartesianViewDomains): void {
    this.renderer.updateViewDomains(domains);
    this.viewportSignal.notify(this.getViewport());
    this.clearPointer();
  }

  public resetView(): void {
    this.renderer.resetViewDomains();
    this.clearPointer();
  }

  public getVisibleDomains() {
    const layout = this.renderer.getLayout();
    if (!layout) return null;
    return {
      x: layout.xScale.getDomain(),
      y: layout.yScale.getDomain(),
      yRight: layout.yScaleRight?.getDomain() ?? null,
    };
  }

  private revision = 0;
  public getRevision() { return this.revision; }
  public prepareUpdate(tween: ChartTween) { return this.renderer.prepareUpdate(tween); }

  public entryReveal(): ChartReveal | undefined {
    if (this.options.paintBackground || this.options.paintOverlay || this.series.some(item => item.paint)) return 'across';
    if (this.series.reduce((n, item) => n + item.xValues.length, 0) >= motionMarkLimit)
      return this.series.every(item => item.type === 'bar') ? 'up' : 'across';
    return undefined;
  }

  public renderBase(context: RenderContext, width: number, height: number, progress = 1): void {
    this.renderer.renderBase(context, width, height, this.axisBadgesOnOverlay ? null : this.hover, progress);
    if (this.refreshSelection) {
      this.refreshSelection = false;
      if (this.cursorKey !== null) {
        this.restoreCursor();
        if (this.hover) for (const listener of this.listeners) listener.data?.();
      } else if (this.pointer) this.setPointer(this.pointer.x, this.pointer.y);
    }
    this.viewportSignal.notify(this.getViewport());
  }

  public renderInteraction(context: RenderContext, width: number, height: number, animate = false) {
    return this.renderer.renderInteraction(context, width, height, this.hover, this.pointer?.y, animate, this.pointer?.x);
  }

  public renderStaticInteraction(context: RenderContext): void {
    this.renderer.renderStaticInteraction(context);
  }

  public setTheme(style: Partial<CartesianChartStyle>): void {
    this.renderer.setTheme(style);
    this.refreshSelection = true;
  }
}
