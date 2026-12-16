/** Stores heatmap data and tracks the visible domains used for rendering and navigation. */

import { motionMarkLimit, type ChartReveal, type ChartTween } from '@fae-suite/charts-core';
import { regionDomains,
  SeriesBindings, type ChartTooltipContext, type ChartTooltipDatumSnapshot, type ChartTooltipOptions,
  type ChartTooltipSource, type DataSource, type RenderContext, LocaleSignal, onlyLocaleChanged, requiredAt,
  ViewportSignal, type ChartWindows, sampleOverview, type ChartRegion, type SelectionVisitor,
} from '@fae-suite/charts-core';
import { HeatmapChartRenderer } from './HeatmapChartRenderer.js';
import { lookupHeatmapCellIndex, normalizeHeatmapData, type NormalizedHeatmapData } from './HeatmapData.js';
import type { HeatmapCell, HeatmapChartOptions, HeatmapChartStyle, HeatmapColorScaleHover, HeatmapTooltipDatum } from './HeatmapTypes.js';
import { heatmapTooltip } from './tooltipContent.js';

type PointerListener = { move?: (x: number, y: number) => void; leave?: () => void };

/** Framework-neutral heatmap data, hit-test, tooltip, and rendering coordinator. */
export class HeatmapChartModel<T = unknown> implements ChartTooltipSource {
  private readonly localeSignal = new LocaleSignal();
  public subscribeLocale = this.localeSignal.subscribe;
  public getLocale() {
    return this.options.locale;
  }
  public getLocaleMessages() {
    return this.options.messages;
  }
  public getDefaultTooltipContent(context: ChartTooltipContext, options: ChartTooltipOptions) {
    return heatmapTooltip(context, this.options, options);
  }
  private readonly viewportSignal = new ViewportSignal();
  private readonly rangeSignal = new ViewportSignal();
  public subscribeViewport = this.viewportSignal.subscribe;
  public subscribeRange = this.rangeSignal.subscribe;
  public getViewport() {
    const { x, y } = this.renderer.getWindow();
    return { x: this.options.xAxis.categories.slice(Math.floor(x.min), Math.ceil(x.max)),
      y: this.options.yAxis.categories.slice(Math.floor(y.min), Math.ceil(y.max)) };
  }
  private data: NormalizedHeatmapData<T>;
  private readonly renderer: HeatmapChartRenderer<T>;
  private hover: ChartTooltipDatumSnapshot | null = null;
  private colorScaleHover: HeatmapColorScaleHover | null = null;
  private pointer: { x: number; y: number } | null = null;
  private readonly listeners = new Set<PointerListener>();
  private options: HeatmapChartOptions<T>;
  private readonly sources = new SeriesBindings();
  private overview?: { data: NormalizedHeatmapData<T>; samples: number[] };

  public constructor(options: HeatmapChartOptions<T>, labelRadius?: () => number, markRadius?: () => number, resolveColor?: (color: string) => string) {
    this.options = options;
    this.data = normalizeHeatmapData(options.cells, options.xAxis.categories.length, options.yAxis.categories.length);
    this.renderer = new HeatmapChartRenderer(options, this.data, labelRadius, markRadius, resolveColor);
  }

  public setTheme(style: Partial<HeatmapChartStyle>): void { this.renderer.setTheme(style); }

  public getTooltipBounds() { return this.renderer.getLayout(); }

  public getInteractionLayout() { return this.renderer.getLayout(); }

  public setViewWindow(window: ChartWindows) {
    this.renderer.setViewWindow(window);
    this.clearPointer();
    this.viewportSignal.notify(this.getViewport());
    this.rangeSignal.notify();
  }

  public isXReversed() { return this.options.xAxis.reverse === true; }

  public getRangeOverview(): number[] {
    if (this.overview?.data !== this.data) {
      const counts = new Float64Array(this.options.xAxis.categories.length);
      for (let index = 0; index < this.data.values.length; index++) {
        const column = this.data.xIndices[index]!;
        counts[column] = counts[column]! + this.data.values[index]!;
      }
      this.overview = { data: this.data, samples: sampleOverview(counts.length, index => counts[index]!) };
    }
    return this.overview.samples;
  }

  public visitSelection(region: ChartRegion, visitor: SelectionVisitor) {
    const layout = this.renderer.getLayout();
    if (!layout) return;
    const xCount = this.options.xAxis.categories.length, yCount = this.options.yAxis.categories.length;
    const bounds = regionDomains(region, layout.xIndex, layout.yIndex);
    const firstX = Math.max(0, Math.ceil(bounds.x.min - 0.5)), lastX = Math.min(xCount - 1, Math.floor(bounds.x.max - 0.5));
    const firstY = Math.max(0, Math.ceil(bounds.y.min - 0.5)), lastY = Math.min(yCount - 1, Math.floor(bounds.y.max - 0.5));
    const emit = (x: number, y: number, index: number) => visitor(layout.xPixel(x + 0.5), layout.yPixel(y + 0.5), 'heatmap', index,
      { xIndex: x, yIndex: y, xCategory: this.options.xAxis.categories[x], yCategory: this.options.yAxis.categories[y],
        value: this.data.values[index], data: this.data.payloads[index] });
    if ((lastX - firstX + 1) * (lastY - firstY + 1) <= this.data.values.length) {
      for (let y = firstY; y <= lastY; y++) for (let x = firstX; x <= lastX; x++) {
        const index = lookupHeatmapCellIndex(this.data, y * xCount + x);
        if (index >= 0) emit(x, y, index);
      }
    } else for (let index = 0; index < this.data.values.length; index++) {
      const x = this.data.xIndices[index]!, y = this.data.yIndices[index]!;
      if (x >= firstX && x <= lastX && y >= firstY && y <= lastY) emit(x, y, index);
    }
  }

  public setOptions(options: HeatmapChartOptions<T>): void {
    this.replaceOptions(options);
    this.sources.clear();
  }

  private replaceOptions(options: HeatmapChartOptions<T>): void {
    if (onlyLocaleChanged(this.options, options)) {
      this.options = options;
      this.renderer.setOptions(options, this.data);
      this.localeSignal.notify();
      return;
    }
    this.options = options;
    this.data = normalizeHeatmapData(options.cells, options.xAxis.categories.length, options.yAxis.categories.length);
    this.revision++;
    this.renderer.setOptions(options, this.data);
    this.clearPointer();
    this.colorScaleHover = null;
    this.viewportSignal.notify(this.getViewport());
    this.rangeSignal.notify();
  }

  public subscribeCrosshair(listener: PointerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Presentation changes do not re-normalize unchanged cells. */
  public updateOptions(options: Partial<Omit<HeatmapChartOptions<T>, 'cells' | 'xAxis' | 'yAxis'>>): void {
    if ('cells' in options || 'xAxis' in options || 'yAxis' in options)
      throw new Error('Use setOptions for heatmap data/category changes.');
    this.options = { ...this.options, ...options };
    this.renderer.setOptions(this.options, this.data);
    this.localeSignal.notify();
  }
  public bindCells(source: DataSource<HeatmapCell<T>>, invalidate?: () => void): () => void {
    const update = () => {
      this.replaceOptions({ ...this.options, cells: source.getSnapshot().data });
    };
    return this.sources.bind('cells', source, update, invalidate);
  }
  public dispose(): void {
    this.sources.clear();
    this.overview = undefined;
    this.clearPointer();
    this.listeners.clear();
    this.viewportSignal.clear();
    this.rangeSignal.clear();
    this.localeSignal.clear();
    this.setOptions({
      ...this.options,
      cells: [],
      xAxis: { ...this.options.xAxis, categories: [] },
      yAxis: { ...this.options.yAxis, categories: [] },
    });
  }

  public getTooltipDatumSnapshot(): ChartTooltipDatumSnapshot | null {
    return this.hover;
  }

  public setPointer(x: number, y: number): boolean {
    const layout = this.renderer.getLayout();
    if (!layout || !Number.isFinite(x + y) || x < layout.left || x >= layout.right || y < layout.top || y >= layout.bottom)
      return this.clearPointer();
    const xPosition = layout.xIndex(x), yPosition = layout.yIndex(y);
    const xIndex = Math.floor(xPosition), yIndex = Math.floor(yPosition);
    const width = this.options.xAxis.categories.length;
    if (xIndex < 0 || xIndex >= width || yIndex < 0 || yIndex >= this.options.yAxis.categories.length)
      return this.clearPointer();
    const cell = this.renderer.cellRect(layout, xIndex, yIndex);
    const lookupIndex = yIndex * width + xIndex;
    const dataIndex = lookupHeatmapCellIndex(this.data, lookupIndex);
    if (dataIndex < 0 || x < cell.x || y < cell.y || x >= cell.x + cell.width || y >= cell.y + cell.height) {
      const cleared = this.clearPointer();
      if (!(this.options.showCrosshair ?? this.options.showCrosshairLabels)) return cleared;
      this.pointer = { x, y };
      return true;
    }
    const datum: HeatmapTooltipDatum<T> = {
      xIndex,
      yIndex,
      xCategory: requiredAt(this.options.xAxis.categories, xIndex),
      yCategory: requiredAt(this.options.yAxis.categories, yIndex),
      value: requiredAt(this.renderer.visibleValues, dataIndex),
      data: this.data.payloads[dataIndex],
    };
    const anchor = {
      x: Math.max(layout.left, Math.min(layout.right, layout.xPixel(xIndex + 0.5))),
      y: Math.max(layout.top, Math.min(layout.bottom, layout.yPixel(yIndex + 0.5))),
    };
    this.pointer = { x, y };
    this.hover = { key: lookupIndex, anchor, data: datum };
    for (const listener of this.listeners) listener.move?.(x, y);
    return true;
  }

  public clearPointer(): boolean {
    if (!this.pointer && !this.hover) return false;
    this.pointer = null;
    this.hover = null;
    for (const listener of this.listeners) listener.leave?.();
    return true;
  }

  public setColorScaleHover(hover: HeatmapColorScaleHover | null): boolean {
    if (
      this.colorScaleHover?.value === hover?.value &&
      this.colorScaleHover?.lower === hover?.lower &&
      this.colorScaleHover?.upper === hover?.upper
    )
      return false;
    this.colorScaleHover = hover;
    return true;
  }

  public hasInteraction(): boolean {
    return this.hover !== null || this.colorScaleHover !== null;
  }

  private revision = 0;
  public getRevision() { return this.revision; }
  public prepareUpdate(tween: ChartTween) { return this.renderer.prepareUpdate(tween); }

  public entryReveal(): ChartReveal | undefined {
    return this.data.values.length >= motionMarkLimit ? 'down' : undefined;
  }

  public renderBase(context: RenderContext, width: number, height: number, progress = 1): void {
    this.renderer.renderBase(context, width, height, progress);
  }

  public renderInteraction(context: RenderContext, width: number, height: number, animate = false) {
    return this.renderer.renderInteraction(context, width, height, this.hover, this.colorScaleHover, animate, this.pointer);
  }
}
