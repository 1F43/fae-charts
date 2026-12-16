/** Tracks spatial series and camera state and supplies data to the three-dimensional renderer. */

import { spatialFrame, animateSpatialFrame, type SpatialFrame } from './SpatialFrame.js';
import {
  chartAppearanceKeys, ChartColorScale, smoothLine, defaultLineInterpolation,
  PointIndex, type ChartTween, motionMarkLimit, type ChartReveal, HoverMotion, renderColorWithAlpha, canvasColors, presentationOf, defaultChartMetrics, defaultChartPresentation, SeriesBindings, type ChartTooltipContext, type ChartTooltipDatumSnapshot, type ChartTooltipOptions,
  type ChartTooltipSource, type DataSource, type RenderContext, LocaleSignal, onlyLocaleChanged, requiredAt,
  ViewportSignal, indexChartSelection, type ChartSelection, type ChartSelectionIndex, type ChartRegion, type SelectionVisitor,
} from '@fae-suite/charts-core';
import type { SpatialChartOptions, SpatialPoint, SpatialTooltipDatum } from './SpatialChartTypes.js';
import { drawWaterfalls } from './waterfalls.js';
import { drawSpatialGrid } from './SpatialGrid.js';
import { SpatialProjection } from './SpatialProjection.js';
import type { Matrix4 } from './SpatialMath.js';
import { SpatialMarks } from './SpatialMarks.js';
import { SpatialPointBuffer } from './SpatialPointBuffer.js';
import { spatialTooltip } from './tooltipContent.js';

function withPoints(series: SpatialChartOptions['series'][number], data: readonly SpatialPoint[]) {
  if (series.type !== 'bubble') return { ...series, data };
  if (!data.every((p): p is SpatialPoint & { magnitude: number } => p.magnitude !== undefined &&
    Number.isFinite(p.magnitude) && p.magnitude >= 0)) throw new RangeError('Expected a nonnegative magnitude for every bubble.');
  return { ...series, data };
}

type CrosshairListener = { move?: (x: number, y: number) => void; leave?: () => void };

export class SpatialChartModel implements ChartTooltipSource {
  private readonly localeSignal = new LocaleSignal();
  public subscribeLocale = this.localeSignal.subscribe;
  public getLocale() {
    return this.options.locale;
  }
  public getLocaleMessages() {
    return this.options.messages;
  }
  public getDefaultTooltipContent(context: ChartTooltipContext, options: ChartTooltipOptions) {
    return spatialTooltip(context, this.options, options);
  }
  private readonly viewportSignal = new ViewportSignal();
  public subscribeViewport = this.viewportSignal.subscribe;
  /** A source can select spatial tiles using these domains and the current camera transform. */
  public getViewport() {
    return {
      x: this.buffer.xScale.getDomain(),
      y: this.buffer.yScale.getDomain(),
      z: this.buffer.zScale.getDomain(),
      matrix: Array.from(this.projection.matrix),
      width: this.projection.width,
      height: this.projection.height,
    };
  }
  private readonly marks = new SpatialMarks();
  private selected: ChartSelectionIndex = new Map();
  private sortedRevision = -1;
  public setSelection(items: ChartSelection, indices = indexChartSelection(items)) {
    this.selected = indices;
    return this.options.series.every(series => series.type === 'column');
  }
  private readonly buffer = new SpatialPointBuffer();
  private options: SpatialChartOptions;
  private readonly sources = new SeriesBindings();
  private readonly projection = new SpatialProjection();
  private hover: ChartTooltipDatumSnapshot | null = null;
  private pointer: { x: number; y: number } | null = null;
  private readonly listeners = new Set<CrosshairListener>();
  private configuredCamera: SpatialChartOptions['camera'];
  private painterOrderProjectionRevision = -1;
  private painterOrder: number[] = [];
  private pointRamp?: ChartColorScale;
  private hidden?: ReadonlySet<string>;

  public constructor(options: SpatialChartOptions) {
    this.options = options;
    const distance = presentationOf(options.style.metrics).spatialCameraDistance;
    if (distance > 0) this.projection.configure({ distance });
    this.setOptions(options);
  }

  public setTheme(style: SpatialChartOptions['style']) {
    this.replaceOptions({ ...this.options, style }, this.hidden);
  }

  public setHiddenSeries(hidden: ReadonlySet<string>) {
    this.buffer.rebuild(this.options, hidden);
    this.hidden = new Set(hidden);
    this.clearPointer();
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public setOptions(options: SpatialChartOptions): void {
    this.replaceOptions(options, undefined);
    this.sources.clear();
  }

  private replaceOptions(options: SpatialChartOptions, hidden: ReadonlySet<string> | undefined): void {
    const ids = new Set<string>();
    for (const series of options.series) {
      if (!series.id?.trim() || ids.has(series.id)) throw new Error('Spatial series IDs must be nonempty and unique.');
      ids.add(series.id);
      if (series.type === 'volume' && (series.dimensions.some(n => !Number.isInteger(n) || n < 2) ||
        series.dimensions.reduce((product, n) => product * n, 1) !== series.data.length ||
        !series.range.every(Number.isFinite) || series.range[0] > series.range[1]))
        throw new RangeError('Volume dimensions and intensity range must describe the sample grid.');
      if (series.type === 'column' && (!Number.isFinite(series.baseline ?? 0) ||
        series.widthRatio !== undefined && !(series.widthRatio > 0 && series.widthRatio <= 1)))
        throw new RangeError('Expected a finite column baseline and a width ratio in (0, 1].');
      if ((series.type === 'surface' || series.type === 'waterfall') && (!Number.isInteger(series.columns) || series.columns < 2 ||
        series.data.length < series.columns * 2 || series.data.length % series.columns))
        throw new RangeError('Surface data must form a rectangular grid of at least two rows and columns.');
    }
    if (onlyLocaleChanged(this.options, options)) {
      this.options = options;

      this.localeSignal.notify();
      return;
    }
    const previousCamera = this.projection.getCamera();
    const cameraChanged = this.projection.configure({
      azimuth: options.camera?.azimuth !== this.configuredCamera?.azimuth ? options.camera?.azimuth : undefined,
      elevation: options.camera?.elevation !== this.configuredCamera?.elevation ? options.camera?.elevation : undefined,
      distance: options.camera?.distance !== this.configuredCamera?.distance ? options.camera?.distance : undefined,
    });
    try {
      this.buffer.rebuild(options, hidden);
    } catch (error) {
      if (cameraChanged) this.projection.configure(previousCamera);
      throw error;
    }
    this.configuredCamera = { ...options.camera };
    this.options = options;
    this.pointRamp = undefined;
    this.hidden = hidden;
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public getVolumeBackend() { return this.marks.volumeBackend; }

  public getRevision(): number {
    return this.buffer.revision;
  }
  public getPositionChanges(since: number): { from: number; to: number } {
    return this.buffer.getPositionChanges(since);
  }

  /** Historical corrections. Fixed domains preserve unaffected positions and GPU spans. */
  public updateSeriesRange(id: string, start: number, points: readonly SpatialPoint[]): void {
    const series = this.options.series.find((item) => item.id === id);
    if (!series || !Number.isInteger(start) || start < 0 || start + points.length > series.data.length)
      throw new Error('Spatial update range is outside the series.');
    const data = series.data.slice();
    for (let i = 0; i < points.length; i++) data[start + i] = requiredAt(points, i);
    this.replaceSeriesRange(id, data, start, start + points.length);
  }
  private replaceSeriesRange(id: string, data: readonly SpatialPoint[], from: number, to: number): void {
    const options = {
      ...this.options,
      series: this.options.series.map((item) => (item.id === id ? withPoints(item, data) : item)),
    };
    if (!this.buffer.tryUpdateRange(id, data, from, to)) {
      this.replaceOptions(options, this.hidden);
      return;
    }
    this.options = options;
    if (from === to) return;
    this.updateProjection(this.projection.width, this.projection.height);
  }
  /** Presentation/camera updates retain existing data and GPU position buffers. */
  public updateOptions(options: Partial<Omit<SpatialChartOptions, 'series' | 'xAxis' | 'yAxis' | 'zAxis'>>): void {
    if ('series' in options || 'xAxis' in options || 'yAxis' in options || 'zAxis' in options)
      throw new Error('Use setOptions for spatial data/domain changes.');
    const cameraChanged = this.projection.configure(options.camera);
    if (options.style) this.pointRamp = undefined;
    this.options = { ...this.options, ...options };
    if (cameraChanged) {
      this.updateProjection(this.projection.width, this.projection.height);
    }
    if ('camera' in options) this.configuredCamera = { ...options.camera };
    this.localeSignal.notify();
  }

  public bindSeries(id: string, source: DataSource<SpatialPoint>, invalidate?: () => void): () => void {
    if (!this.options.series.some((item) => item.id === id)) throw new Error(`Unknown spatial series: ${id}`);
    let revision = -1;
    const update = () => {
      const snapshot = source.getSnapshot(),
        change = snapshot.change;
      if (change?.kind === 'updateRange' && change.previousRevision === revision)
        this.replaceSeriesRange(id, snapshot.data, change.from, change.to);
      else
        this.replaceOptions({
          ...this.options,
          series: this.options.series.map((item) => (item.id === id ? withPoints(item, snapshot.data) : item)),
        }, this.hidden);
      revision = snapshot.revision;
    };
    return this.sources.bind(id, source, update, invalidate);
  }
  public dispose(): void {
    this.shown = undefined;
    this.motion.reset();
    this.sources.clear();
    this.clearPointer();
    this.listeners.clear();
    this.viewportSignal.clear();
    this.localeSignal.clear();
    this.setOptions({ ...this.options, series: [] });
    this.painterOrder = [];
  }
  public getPositions(): Float32Array {
    return this.buffer.positions;
  }
  public getPoints(): readonly SpatialPoint[] {
    return this.buffer.points;
  }
  public getMatrix(): Matrix4 {
    return this.projection.matrix;
  }
  public getPointColor(index: number, ramp?: ChartColorScale, tone?: number): string {
    const color = this.buffer.pointSeries[index]?.color;
    if (color) return color;
    const { pointColors, hoverColor } = this.options.style;
    const scale = ramp ?? (this.pointRamp ??= new ChartColorScale({
      min: -1, max: 1, colors: pointColors.length ? pointColors : [hoverColor],
    }));
    return scale.color(tone ?? requiredAt(this.buffer.positions, index * 3 + 1));
  }

  public getPointSize(index = 0): number {
    return this.buffer.pointSeries[index]?.size ?? 2 * (this.options.style.metrics ?? defaultChartMetrics).pointRadius;
  }

  public getPointSizeRanges(): readonly Readonly<{ offset: number; length: number; size: number }>[] {
    return this.buffer.sizeRanges;
  }

  private pointIndex?: PointIndex;
  private pointerReads = 0;

  public updateProjection(width: number, height: number): void {
    const p = presentationOf(this.options.style.metrics);
    if (!this.projection.update(this.buffer, width, height, p.spatialPadding, this.options.legend ? p.legendBand : 0)) return;
    this.marks.clear();
    this.pointIndex = undefined;
    this.pointerReads = 0;
    this.motion.reset();
    if (this.pointer) this.setPointer(this.pointer.x, this.pointer.y);
    this.viewportSignal.notify(this.getViewport());
  }

  public orbit(deltaX: number, deltaY: number): void {
    this.projection.orbit(deltaX, deltaY);
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public getCamera() { return this.projection.getCamera(); }

  public setCamera(camera: NonNullable<SpatialChartOptions['camera']>): void {
    if (this.projection.configure(camera)) this.updateProjection(this.projection.width, this.projection.height);
  }

  public resetCamera(camera: NonNullable<SpatialChartOptions['camera']>): void {
    this.projection.configure(camera);
    this.projection.resetTarget();
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public zoom(delta: number): void {
    this.projection.zoom(delta);
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public pan(deltaX: number, deltaY: number): void {
    this.projection.pan(deltaX, deltaY);
    this.updateProjection(this.projection.width, this.projection.height);
  }

  public subscribeCrosshair(listener: CrosshairListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getTooltipDatumSnapshot(): ChartTooltipDatumSnapshot | null {
    return this.hover;
  }

  public getTooltipBounds() {
    const p = presentationOf(this.options.style.metrics);
    return { left: 0, right: this.projection.width, top: this.options.legend ? p.legendBand : 0,
      bottom: this.projection.height - this.options.style.fontSize * p.labelLineHeight };
  }

  public setPointer(x: number, y: number, hitRadius = presentationOf(this.options.style.metrics).spatialHitRadius): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(hitRadius) || hitRadius < 0) return this.clearPointer();
    const tieTolerance = presentationOf(this.options.style.metrics).spatialHitTieTolerance
      ?? defaultChartPresentation.spatialHitTieTolerance;
    this.pointer = { x, y };
    let nearest = -1;
    let nearestDistance = Infinity;
    let nearestDepth = Number.POSITIVE_INFINITY;
    this.projection.ensureVolume(this.buffer);
    const projected = this.projection.points;
    const count = this.buffer.points.length;
    if (count >= 512 && !this.pointIndex && ++this.pointerReads === 2) {
      const index = this.pointIndex = new PointIndex();
      for (let i = 0; i < count; i++) {
        if (Number.isFinite(projected[i * 3 + 2]))
          index.add(i, projected[i * 3]!, projected[i * 3 + 1]!, this.getPointSize(i) / 2);
      }
    }
    const nearby = this.pointIndex?.nearby(x,y,hitRadius)?.sort((a,b) => a-b);
    for (let i=0; i<(nearby?.length ?? count); i++) {
      const index = nearby ? nearby[i]! : i;
      const dx = projected[index * 3]! - x;
      const radius = Math.min(nearestDistance, Math.max(hitRadius, this.getPointSize(index) / 2));
      if (Math.abs(dx) > radius) continue;
      const dy = projected[index * 3 + 1]! - y;
      if (Math.abs(dy) > radius) continue;
      const depth = requiredAt(this.projection.points, index * 3 + 2);
      if (!Number.isFinite(depth)) continue;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > radius || (Math.abs(distance - nearestDistance) < tieTolerance && depth >= nearestDepth)) continue;
      nearest = index;
      nearestDistance = distance;
      nearestDepth = depth;
    }
    const mark = this.marks.pick(x, y, Math.min(hitRadius, nearestDistance));
    if (mark >= 0) nearest = mark;
    if (nearest < 0) return this.clearPointer();
    const series = requiredAt(this.buffer.pointSeries, nearest);
    const datum: SpatialTooltipDatum = {
      seriesId: series.id,
      seriesName: series.name,
      pointIndex: series.index,
      point: requiredAt(this.buffer.points, nearest),
    };
    this.hover = {
      key: nearest,
      anchor: { x: requiredAt(this.projection.points, nearest * 3), y: requiredAt(this.projection.points, nearest * 3 + 1) },
      data: datum,
    };
    for (const listener of this.listeners) listener.move?.(x, y);
    return true;
  }

  public clearPointer(): boolean {
    if (!this.hover && !this.pointer) return false;
    this.hover = null;
    this.pointer = null;
    for (const listener of this.listeners) listener.leave?.();
    return true;
  }

  public renderGrid(context: RenderContext, width: number, height: number, clear = true): void {
    this.updateProjection(width, height);
    this.drawGrid(context, width, height, clear, () => this.renderGeometry(context));
  }

  private drawGrid(context: RenderContext, width: number, height: number, clear: boolean, beforeLabels?: () => void): void {
    drawSpatialGrid(
      context,
      width,
      height,
      clear,
      this.options,
      this.projection.matrix,
      this.buffer.xScale,
      this.buffer.yScale,
      this.buffer.zScale,
      beforeLabels,
    );
  }

  private readonly motion = new HoverMotion<ChartTooltipDatumSnapshot>();

  public renderInteraction(context: RenderContext, _width?: number, _height?: number, animate = false) {
    context.clear('transparent');
    const duration = animate ? presentationOf(this.options.style.metrics).animationUpdateDuration : 0;
    return this.motion.draw(context, this.hover?.key ?? null, this.hover, duration, item => this.drawHover(context, item));
  }

  private drawHover(context: RenderContext, hover: ChartTooltipDatumSnapshot) {
    const metrics = this.options.style.metrics ?? defaultChartMetrics;
    if (this.marks.highlight(context, Number(hover.key), this.options.style)) return;
    const radius = this.getPointSize(Number(hover.key)) / 2 * presentationOf(metrics).spatialPointHoverScale;
    context.drawCircle(hover.anchor.x, hover.anchor.y, radius, {
      fillColor: this.options.style.hoverColor,
      strokeColor: this.options.style.backgroundColor,
      strokeWidth: metrics.axisStrokeWidth,
    });
  }

  public visitSelection(region: ChartRegion, visit: SelectionVisitor) {
    this.projection.ensureVolume(this.buffer);
    for (let index = 0; index < this.buffer.points.length; index++) {
      const points = this.projection.points;
      const x = points[index * 3]!, y = points[index * 3 + 1]!;
      if (!Number.isFinite(points[index * 3 + 2]) || x < region.left || x > region.right || y < region.top || y > region.bottom) continue;
      const series = this.buffer.pointSeries[index]!;
      visit(x, y, series.id, series.index, { ...this.buffer.points[index]! });
    }
  }

  /** Backend-neutral projected-point plane used either explicitly or when a
   * host cannot retain a WebGL2 context. */
  public renderPoints2D(context: RenderContext, width: number, height: number, clear = true, progress = 1): void {
    this.updateProjection(width, height);
    if (clear) context.clear('transparent');
    this.drawPoints(context, progress);
  }

  private drawPoints(context: RenderContext, progress: number, frame?: SpatialFrame) {
    const vertices = frame?.vertices ?? this.projection.points;
    if (!this.buffer.sizeRanges.length) return;
    if (frame || this.painterOrderProjectionRevision !== this.projection.revision) {
      this.painterOrder.length = 0;
      for (const { offset, length } of this.buffer.sizeRanges) {
        for (let i = offset; i < offset + length; i++) {
          if (Number.isFinite(vertices[i * 3 + 2]) && this.buffer.pointSeries[i]?.drawPoint)
            this.painterOrder.push(i);
        }
      }
      this.painterOrder.sort(
        (left, right) => vertices[right * 3 + 2]! - vertices[left * 3 + 2]!,
      );
      this.painterOrderProjectionRevision = frame ? -1 : this.projection.revision;
    }
    for (const index of this.painterOrder) {
      context.drawCircle(
        requiredAt(vertices, index * 3),
        requiredAt(vertices, index * 3 + 1),
        progress * Math.max(1, (frame?.sizes[index] ?? this.getPointSize(index)) / 2),
        {
          fillColor: this.getPointColor(index, undefined, frame?.tones[index]),
        },
      );
    }
  }

  private shown?: SpatialFrame;

  public prepareUpdate(tween: ChartTween) {
    if (!this.shown) return;
    const frame = spatialFrame(this.buffer, this.projection);
    animateSpatialFrame(tween, this.shown, frame);
    return (ctx: RenderContext, width: number, height: number) => this.drawBase(ctx, width, height, 1, frame);
  }

  public entryReveal(): ChartReveal | undefined {
    if (this.buffer.marks.some(mark => mark.series.type === 'volume')) return 'outward';
    if (this.buffer.faces.length || this.buffer.waterfalls.length) return 'up';
    if (this.buffer.points.length >= motionMarkLimit) return this.buffer.lines.length ? 'across' : 'outward';
    return undefined;
  }

  /** Single retained Canvas2D base plane. The plot and projected axes share a
   * presentation buffer so a host cannot composite one without the other. */
  public renderBase2D(context: RenderContext, width: number, height: number, progress = 1): void {
    this.updateProjection(width, height);
    this.drawBase(context, width, height, progress);
  }

  private drawBase(context: RenderContext, width: number, height: number, progress: number, frame?: SpatialFrame) {
    context.clear(this.options.style.backgroundColor);
    this.shown = frame ?? (progress === 1 && !this.entryReveal() ? spatialFrame(this.buffer, this.projection) : undefined);
    if (progress <= 0) { this.drawGrid(context, width, height, false); return; }
    if (this.buffer.waterfalls.length || this.buffer.marks.length || this.buffer.faces.length || this.buffer.lines.length || this.options.series.some(series => series.type === 'bubble')) {
      this.drawGrid(context, width, height, false, () => {
        this.renderGeometry(context, progress, frame);
        this.drawPoints(context, progress, frame);
      });
    } else {
      this.drawPoints(context, progress, frame);
      this.drawGrid(context, width, height, false);
    }
  }

  private renderGeometry(context: RenderContext, progress = 1, frame?: SpatialFrame) {
    this.marks.draw(context, this.buffer, this.projection, this.options.style, this.selected, progress, frame);
    this.renderFaces(context);
    drawWaterfalls(context, this.buffer, this.projection, this.options.style);
    const vertices = frame?.vertices ?? this.projection.points;
    for (const line of this.buffer.lines) {
      let points: { x: number; y: number }[] = [];
      const flush = () => {
        if (points.length > 1) context.drawPath((line.interpolation ?? defaultLineInterpolation) === 'smooth'
          ? smoothLine(points, true) : points, { strokeColor: line.color ?? canvasColors.accent,
          strokeWidth: line.width, cap: 'round', join: 'round' });
        points = [];
      };
      const end = line.offset + Math.ceil((line.end - line.offset) * progress);
      for (let i = line.offset * 3; i < end * 3; i += 3) {
        if (!Number.isFinite(this.projection.geometryDepths[i / 3])) flush();
        else points.push({ x: vertices[i]!, y: vertices[i + 1]! });
      }
      flush();
    }
  }

  public setMeshColors(colors: ReadonlyMap<string, ChartColorScale>) {
    for (const face of this.buffer.faces) {
      if (face.seriesId) face.shades = colors.get(face.seriesId);
    }
  }

  private renderFaces(context: RenderContext): void {
    const { faces } = this.buffer;
    if (!faces.length) return;
    const vertices = this.projection.points;
    const depths = this.projection.geometryDepths;
    if (this.sortedRevision !== this.projection.revision) {
      for (const face of faces) face.depth = (depths[face.a]! + depths[face.b]! + depths[face.c]!) / 3;
      faces.sort((a, b) => b.depth - a.depth);
      this.sortedRevision = this.projection.revision;
    }
    const { style } = this.options;
    const low = `var(${chartAppearanceKeys.spatialSurfaceLow}, ${canvasColors.auxiliary})`;
    const high = `var(${chartAppearanceKeys.spatialSurfaceHigh}, ${canvasColors.accent})`;
    const edge = `var(${chartAppearanceKeys.spatialSurfaceEdge}, ${canvasColors.border})`;
    const strokeWidth = (style.metrics ?? defaultChartMetrics).gridStrokeWidth;
    const { spatialMeshOpacity, spatialSurfaceStrokeWidth: seam } = presentationOf(style.metrics);
    const meshInk = renderColorWithAlpha(edge, spatialMeshOpacity);
    const paints = new Map<string, string[]>();
    const point = (index: number) => ({ x: vertices[index * 3]!, y: vertices[index * 3 + 1]! });
    for (const { a, b, c, depth, tone, wireframe, mesh, lowColor = low, color, shades } of faces) {
      if (!Number.isFinite(depth)) continue;
      let paint = shades?.color(tone);
      if (!paint) {
        const level = Math.round(tone * 24);
        const target = color ?? high;
        const key = lowColor + '|' + target;
        let palette = paints.get(key);
        if (!palette) { palette = []; paints.set(key, palette); }
        paint = palette[level] ??= `color-mix(in srgb, ${target} ${level / 24 * 100}%, ${lowColor})`;
      }
      context.drawPath([point(a), point(b), point(c)], wireframe ? { closed: true, strokeColor: edge, strokeWidth } :
        { closed: true, fillColor: paint, strokeColor: mesh ? meshInk : seam ? paint : undefined, strokeWidth: mesh ? strokeWidth : seam });
    }
  }
}
