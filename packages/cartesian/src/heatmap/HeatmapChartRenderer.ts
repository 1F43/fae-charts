/** Paints heatmap axes and cells using the current chart layout and visual settings. */

import { markProgress, motionMarkLimit, type ChartTween } from '@fae-suite/charts-core';
import {
  type ChartTooltipDatumSnapshot, type RectOptions, type RenderContext, requiredAt,
  type BadgeBounds, maskAxisTicks, canvasColors, HoverMotion, presentationOf, axisBadgeSpacing, drawCrosshairBadges, drawCrosshairLines, crosshairColors, defaultChartMetrics, defaultMarkRadius,
  type ChartWindows,
} from '@fae-suite/charts-core';
import { drawHeatmapAxes, drawHeatmapGrid } from './HeatmapAxes.js';
import { HeatmapColorScale } from './HeatmapColorScale.js';
import { lookupHeatmapCellIndex, type NormalizedHeatmapData } from './HeatmapData.js';
import { defaultHeatmapChartStyle } from './HeatmapDefaults.js';
import type {
  HeatmapChartOptions,
  HeatmapChartStyle,
  HeatmapColorScaleHover,
  HeatmapTooltipDatum,
} from './HeatmapTypes.js';

export interface HeatmapLayout {
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  cellWidth: number;
  cellHeight: number;
  xLabelStride: number;
  yLabelStride: number;
  xAxisPosition: 'top' | 'bottom';
  yAxisPosition: 'left' | 'right';
  xReversed: boolean;
  yReversed: boolean;
  window: ChartWindows;
  xPixel(index: number): number;
  yPixel(index: number): number;
  xIndex(pixel: number): number;
  yIndex(pixel: number): number;
}

/** Retained category-grid renderer. Base cells and pointer interaction are isolated. */
export class HeatmapChartRenderer<T = unknown> {
  private style: HeatmapChartStyle;
  private layout: HeatmapLayout | null = null;
  private geometry = new Float32Array(0);
  private visibleIndices: number[] = [];
  private colorScale: HeatmapColorScale;
  private cellPaints: RectOptions[] = [];
  private theme: Partial<HeatmapChartStyle> = {};
  private viewWindow?: ChartWindows;
  private windowDirty = false;

  public constructor(
    private options: HeatmapChartOptions<T>,
    private data: NormalizedHeatmapData<T>,
    private readonly labelRadius = () => defaultMarkRadius,
    private readonly markRadius = () => 0,
    private readonly resolveColor?: (color: string) => string,
  ) {
    this.style = { ...defaultHeatmapChartStyle, ...options.style };
    this.colorScale = new HeatmapColorScale(options.colorScale, this.resolveColor);
  }

  public setOptions(options: HeatmapChartOptions<T>, data: NormalizedHeatmapData<T>): void {
    this.motion.reset();
    this.options = options;
    this.data = data;
    if (!data.values.length) this.shown = undefined;
    this.style = { ...defaultHeatmapChartStyle, ...this.theme, ...options.style };
    this.colorScale = new HeatmapColorScale(options.colorScale, this.resolveColor);
    this.layout = null;
    this.geometry = new Float32Array(0);
    this.cellPaints = [];
  }

  public getLayout(): HeatmapLayout | null {
    return this.layout;
  }

  public setViewWindow(window: ChartWindows) {
    this.viewWindow = window;
    this.windowDirty = true;
  }

  public getWindow(): ChartWindows {
    return this.viewWindow ?? { x: { min: 0, max: this.options.xAxis.categories.length },
      y: { min: 0, max: this.options.yAxis.categories.length } };
  }

  public setTheme(theme: Partial<HeatmapChartStyle>): void {
    this.theme = theme;
    this.setOptions(this.options, this.data);
  }

  private shown?: { data: NormalizedHeatmapData; columns: number };

  public get visibleValues() { return this.shown?.data.xIndices === this.data.xIndices ? this.shown.data.values : this.data.values; }

  public prepareUpdate(tween: ChartTween) {
    const old = this.shown;
    if (!old) return;
    const values = this.data.values.slice();
    for (let i = 0; i < values.length; i++) {
      const x = this.data.xIndices[i]!, y = this.data.yIndices[i]!;
      if (x >= old.columns) continue;
      const index = lookupHeatmapCellIndex(old.data, y * old.columns + x);
      tween.number(old.data.values[index], values[i], n => { values[i] = n; });
    }
    const frame = { ...this.data, values };
    return (ctx: RenderContext, width: number, height: number) => this.renderBase(ctx, width, height, 1, frame);
  }

  public renderBase(context: RenderContext, width: number, height: number, progress = 1, frame = this.data): void {
    this.shown = frame.values.length < motionMarkLimit ? { data: frame, columns: this.options.xAxis.categories.length } : undefined;
    if (frame === this.data) this.motion.reset();
    const layout =
      !this.windowDirty && this.layout?.width === width && this.layout.height === height
        ? this.layout
        : this.createLayout(context, width, height);
    if (layout !== this.layout) {
      this.layout = layout;
      this.buildGeometry(layout);
      this.windowDirty = false;
    }
    context.clear(this.style.backgroundColor);
    drawHeatmapAxes(context, layout, this.style, this.options, this.ticks, (axis, category, index) =>
      this.formatCategory(axis, category, index),
    );
    context.save();
    try {
      context.clipRect(layout.left, layout.top, layout.right - layout.left, layout.bottom - layout.top);
      const radius = Math.max(0, this.options.cell?.radius ?? this.markRadius());
      for (let position = 0; progress > 0 && position < this.visibleIndices.length; position += 1) {
        const offset = position * 4;
        const index = requiredAt(this.visibleIndices, position);
        const t = markProgress(progress, position, this.visibleIndices.length);
        if (!t) continue;
        const w = requiredAt(this.geometry, offset + 2);
        const h = requiredAt(this.geometry, offset + 3);
        const x = requiredAt(this.geometry, offset) + w*(1-t)/2;
        const y = requiredAt(this.geometry, offset + 1) + h*(1-t)/2;
        const cellWidth = w*t, cellHeight = h*t;
        const paint = frame === this.data ? this.cellPaints[index] :
          { ...this.cellPaints[index], fillColor: this.colorScale.color(frame.values[index]!) };
        if (radius > 0) context.drawRoundedRect(x, y, cellWidth, cellHeight, { ...paint, radius });
        else context.drawRect(x, y, cellWidth, cellHeight, paint);
      }
      if (this.options.showGrid !== false) drawHeatmapGrid(context, layout, this.style);
    } finally {
      context.restore();
    }
  }

  private readonly ticks: BadgeBounds[] = [];
  private readonly motion = new HoverMotion<ChartTooltipDatumSnapshot>();

  public renderInteraction(
    context: RenderContext,
    width: number,
    height: number,
    hover: ChartTooltipDatumSnapshot | null,
    colorScaleHover: HeatmapColorScaleHover | null,
    animate = false,
    pointer?: { x: number; y: number } | null,
  ) {
    let active = false;
    const layout = this.layout;
    if (!layout || layout.width !== width || layout.height !== height) return;
    const metrics = this.style.metrics ?? defaultChartMetrics;
    const radius = Math.max(0, this.options.cell?.radius ?? this.markRadius());
    const style = {
      strokeColor: this.options.emphasis?.borderColor ?? this.style.selectionColor,
      strokeWidth: Math.max(0, this.options.emphasis?.borderWidth ?? metrics.markHoverStrokeWidth),
      radius,
    };
    context.save();
    try {
      context.clipRect(layout.left, layout.top, layout.right - layout.left, layout.bottom - layout.top);
      if (colorScaleHover) {
        const dimOutside = !!this.options.colorScale.legend;
        const background = this.style.backgroundColor === 'transparent' ? canvasColors.background : this.style.backgroundColor;
        const paint = dimOutside ? { radius, fillColor: `var(--chart-heatmap-scale-dim-fill, color-mix(in srgb, ${background} 72%, transparent))` } : style;
        for (let position = 0; position < this.visibleIndices.length; position += 1) {
          const index = requiredAt(this.visibleIndices, position);
          const value = requiredAt(this.data.values, index);
          const matches = value >= colorScaleHover.lower && value <= colorScaleHover.upper;
          if (dimOutside ? matches : !matches) continue;
          const offset = position * 4;
          const x = requiredAt(this.geometry, offset);
          const y = requiredAt(this.geometry, offset + 1);
          const cellWidth = requiredAt(this.geometry, offset + 2);
          const cellHeight = requiredAt(this.geometry, offset + 3);
          if (radius > 0) context.drawRoundedRect(x, y, cellWidth, cellHeight, paint);
          else context.drawRect(x, y, cellWidth, cellHeight, paint);
        }
      }
      active = this.motion.draw(context, hover?.key ?? null, hover, animate ? presentationOf(metrics).animationUpdateDuration : 0, item => {
        const datum = item.data as HeatmapTooltipDatum<T>;
        const rect = this.cellRect(layout, datum.xIndex, datum.yIndex);
        if (radius > 0) context.drawRoundedRect(rect.x, rect.y, rect.width, rect.height, style);
        else context.drawRect(rect.x, rect.y, rect.width, rect.height, style);
      });
    } finally { context.restore(); }
    if ((hover || pointer) && (this.options.showCrosshair ?? this.options.showCrosshairLabels)) {
      const datum = hover?.data as HeatmapTooltipDatum<T> | undefined;
      const xi = datum?.xIndex ?? Math.floor(layout.xIndex(pointer!.x));
      const yi = datum?.yIndex ?? Math.floor(layout.yIndex(pointer!.y));
      const x = Math.max(layout.left, Math.min(layout.right, layout.xPixel(xi + 0.5)));
      const y = Math.max(layout.top, Math.min(layout.bottom, layout.yPixel(yi + 0.5)));
      drawCrosshairLines(context, layout, x, y, crosshairColors.line, true, metrics);
      if (this.options.showCrosshairLabels) {
        const { fontSize, axisLabelRadius = this.labelRadius() } = this.style;
        const beforeDraw = (rect: BadgeBounds) => maskAxisTicks(context, this.ticks, rect,
          this.style.backgroundColor === 'transparent' ? canvasColors.background : this.style.backgroundColor,
          axisBadgeSpacing(fontSize, metrics).gap);
        drawCrosshairBadges(context, layout, { fontSize, radius: axisLabelRadius, metrics },
          { beforeDraw, side: layout.xAxisPosition, position: x, label: this.formatCategory('x', this.options.xAxis.categories[xi]!, xi) },
          { beforeDraw, side: layout.yAxisPosition, position: y, label: this.formatCategory('y', this.options.yAxis.categories[yi]!, yi) });
      }
    }
    return active;
  }

  private createLayout(context: RenderContext, width: number, height: number): HeatmapLayout {
    const xFont = context.getFont(this.style.fontSize, this.options.xAxis.labelFontWeight);
    const yFont = context.getFont(this.style.fontSize, this.options.yAxis.labelFontWeight);
    const yLabels = this.options.yAxis.categories.map((category, index) => this.formatCategory('y', category, index));
    let widestYLabel = 0;
    for (const label of yLabels)
      widestYLabel = Math.max(widestYLabel, context.measureText(label, this.style.fontSize, yFont));
    const metrics = this.style.metrics ?? defaultChartMetrics;
    const p = presentationOf(metrics);
    const badges = axisBadgeSpacing(this.style.fontSize, metrics);
    const labelInset = this.options.showCrosshairLabels ? 2 * (badges.gap + badges.padding) : 0;
    const xAxisPosition = this.options.xAxis.position ?? 'bottom';
    const yAxisPosition = this.options.yAxis.position ?? 'left';
    const xReversed = this.options.xAxis.reverse === true, yReversed = this.options.yAxis.reverse === true;
    const yGutter = Math.max(p.plotMinAxisWidth, Math.ceil(widestYLabel + Math.max(metrics.axisLabelGap + p.plotPadding, labelInset)));
    const left = Math.min(width - 1, yAxisPosition === 'left' ? yGutter : p.plotEndPadding);
    const right = Math.max(left + 1, width - (yAxisPosition === 'right' ? yGutter : p.plotEndPadding));
    const xAxisSpace = metrics.axisLabelGap + this.style.fontSize + (this.options.xAxis.title ? this.style.fontSize + p.axisTitleGap : 0);
    const badgeBand = this.options.showCrosshairLabels ? badges.height + 2 * badges.gap : 0;
    const xGutter = Math.max(p.plotMinAxisHeight + p.axisTitleGap, xAxisSpace, badgeBand +
      (this.options.xAxis.title ? this.style.fontSize + p.axisTitleGap : 0));
    const top = Math.min(height - 1, xAxisPosition === 'top' ? xGutter : p.heatmapPadding + (this.options.yAxis.title ? p.axisTitleGap : 0));
    const bottom = Math.max(top + 1, height - (xAxisPosition === 'bottom' ? xGutter : p.heatmapPadding));
    const window = this.getWindow();
    const xCount = Math.max(1, window.x.max - window.x.min);
    const yCount = Math.max(1, window.y.max - window.y.min);
    const cellWidth = (right - left) / xCount;
    const cellHeight = (bottom - top) / yCount;
    let widestX = 1;
    for (let index = 0; index < this.options.xAxis.categories.length; index += 1) {
      widestX = Math.max(
        widestX,
        context.measureText(
          this.formatCategory('x', requiredAt(this.options.xAxis.categories, index), index),
          this.style.fontSize,
          xFont,
        ),
      );
    }
    const xLabelStride = Math.max(1, Math.ceil((widestX + metrics.axisLabelGap) / Math.max(1, cellWidth)));
    const yLabelStride = Math.max(1, Math.ceil((this.style.fontSize + p.labelGap) / Math.max(1, cellHeight)));
    const xStart = xReversed ? right : left, xStep = xReversed ? -cellWidth : cellWidth;
    const yStart = yReversed ? top : bottom, yStep = yReversed ? cellHeight : -cellHeight;
    return { width, height, left, top, right, bottom, cellWidth, cellHeight, xLabelStride, yLabelStride,
      xAxisPosition, yAxisPosition, xReversed, yReversed, window,
      xPixel: index => xStart + (index - window.x.min) * xStep,
      yPixel: index => yStart + (index - window.y.min) * yStep,
      xIndex: pixel => window.x.min + (pixel - xStart) / xStep,
      yIndex: pixel => window.y.min + (pixel - yStart) / yStep,
    };
  }

  private buildGeometry(layout: HeatmapLayout): void {
    const length = this.data.values.length;
    const visible = this.visibleIndices;
    visible.length = 0;
    const { x, y } = layout.window;
    const left = Math.floor(x.min), right = Math.ceil(x.max);
    const bottom = Math.floor(y.min), top = Math.ceil(y.max);
    if ((right - left) * (top - bottom) < length) {
      const columns = this.options.xAxis.categories.length;
      for (let row = bottom; row < top; row++) for (let column = left; column < right; column++) {
        const index = lookupHeatmapCellIndex(this.data, row * columns + column);
        if (index >= 0) visible.push(index);
      }
    } else for (let index = 0; index < length; index++) {
      const column = requiredAt(this.data.xIndices, index), row = requiredAt(this.data.yIndices, index);
      if (column >= left && column < right && row >= bottom && row < top) visible.push(index);
    }
    if (this.geometry.length < visible.length * 4) this.geometry = new Float32Array(visible.length * 4);
    if (!this.cellPaints.length) this.buildPaints();
    for (let position = 0; position < visible.length; position++) {
      const index = requiredAt(visible, position);
      const offset = position * 4;
      const rect = this.cellRect(layout, requiredAt(this.data.xIndices, index), requiredAt(this.data.yIndices, index));
      this.geometry[offset] = rect.x;
      this.geometry[offset + 1] = rect.y;
      this.geometry[offset + 2] = rect.width;
      this.geometry[offset + 3] = rect.height;
    }
  }

  private buildPaints(): void {
    this.cellPaints = new Array<RectOptions>(this.data.values.length);
    const strokeWidth = Math.max(0, this.options.cell?.borderWidth ?? (this.style.metrics ?? defaultChartMetrics).heatmapCellBorderWidth);
    const paintsByColor = new Map<string, RectOptions>();
    for (let index = 0; index < this.data.values.length; index += 1) {
      const fillColor = this.colorScale.color(requiredAt(this.data.values, index));
      let paint = paintsByColor.get(fillColor);
      if (!paint) {
        paint = { fillColor, strokeColor: strokeWidth > 0 ? this.style.cellBorderColor : null, strokeWidth };
        paintsByColor.set(fillColor, paint);
      }
      this.cellPaints[index] = paint;
    }
  }

  public cellRect(
    layout: HeatmapLayout,
    xIndex: number,
    yIndex: number,
  ): { x: number; y: number; width: number; height: number } {
    const gap = Math.max(0, this.options.cell?.gap ?? (this.style.metrics ?? defaultChartMetrics).heatmapCellGap);
    const horizontalInset = Math.min(gap / 2, Math.max(0, (layout.cellWidth - 1) / 2));
    const verticalInset = Math.min(gap / 2, Math.max(0, (layout.cellHeight - 1) / 2));
    return {
      x: layout.xPixel(xIndex + Number(layout.xReversed)) + horizontalInset,
      y: layout.yPixel(yIndex + Number(!layout.yReversed)) + verticalInset,
      width: Math.max(1, layout.cellWidth - horizontalInset * 2),
      height: Math.max(1, layout.cellHeight - verticalInset * 2),
    };
  }

  private formatCategory(axis: 'x' | 'y', category: string, index: number): string {
    const options = axis === 'x' ? this.options.xAxis : this.options.yAxis;
    return options.format?.(category, index) ?? category;
  }
}
