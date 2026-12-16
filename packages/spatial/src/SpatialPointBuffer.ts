/** Defines points, waterfalls, and marks for spatial point buffer. */

import { NumericScale, requiredAt, resolveNumericDomain, defaultChartMetrics, presentationOf } from '@fae-suite/charts-core';
import type { SpatialAxisOptions, SpatialChartOptions, SpatialPoint, SpatialColumnSeries, SpatialVectorSeries, SpatialVolumeSeries, SpatialWaterfallSeries } from './SpatialChartTypes.js';

function finitePoint(point: SpatialPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}

function spatialScale(
  points: readonly SpatialPoint[],
  key: keyof Pick<SpatialPoint, 'x' | 'y' | 'z'>,
  options?: SpatialAxisOptions,
) {
  function* values() {
    for (const point of points) yield point[key];
  }
  const scale = new NumericScale('linear', resolveNumericDomain(values(), options ?? {}));
  scale.setRange(-1, 1);
  return scale;
}

type MarkSeries = SpatialColumnSeries | SpatialVectorSeries | SpatialVolumeSeries;

function spacing(data: readonly SpatialPoint[], key: 'x' | 'y') {
  const values = Array.from(new Set(data.map(p => p[key]))).sort((a, b) => a - b);
  let gap = Infinity;
  for (let i = 1; i < values.length; i++) gap = Math.min(gap, values[i]! - values[i - 1]!);
  return Number.isFinite(gap) ? gap : 1;
}

export class SpatialPointBuffer {
  waterfalls: { series: SpatialWaterfallSeries; start: number }[] = [];
  marks: { series: MarkSeries; start: number; end: number; dx: number; dy: number }[] = [];
  positions = new Float32Array(0);
  points: SpatialPoint[] = [];
  pointSeries: Array<{ id: string; name: string; index: number; size: number; color?: string; drawPoint: boolean }> = [];
  lines: { offset: number; end: number; width: number; color?: string; interpolation?: 'linear' | 'smooth' }[] = [];
  faces: { a: number; b: number; c: number; wireframe: boolean; depth: number; tone: number; seriesId?: string; shades?: import('@fae-suite/charts-core').ChartColorScale; iso?: boolean; mesh?: boolean; lowColor?: string; color?: string }[] = [];
  sizeRanges: Array<{ offset: number; length: number; size: number }> = [];
  xScale = spatialScale([], 'x');
  yScale = spatialScale([], 'y');
  zScale = spatialScale([], 'z');
  revision = 0;
  private seriesOffsets = new Map<string, { offset: number; length: number; complete: boolean }>();
  private positionChanges: { revision: number; from: number; to: number }[] = [];
  private fixedDomains = false;

  rebuild(options: SpatialChartOptions, hidden?: ReadonlySet<string>): void {
    const points: SpatialPoint[] = [];
    const marks: SpatialPointBuffer['marks'] = [];
    const waterfalls: SpatialPointBuffer['waterfalls'] = [];
    const extent: SpatialPoint[] = [];
    const pointSeries: SpatialPointBuffer['pointSeries'] = [];
    const lines: SpatialPointBuffer['lines'] = [];
    const faces: SpatialPointBuffer['faces'] = [];
    const sizeRanges: SpatialPointBuffer['sizeRanges'] = [];
    const seriesOffsets: SpatialPointBuffer['seriesOffsets'] = new Map();
    for (const series of options.series) {
      if (series.visible === false || hidden?.has(series.id)) continue;
      const offset = points.length;
      const surface = series.type === 'surface' ? new Int32Array(series.data.length).fill(-1) : undefined;
      const size = Math.max(1, Number.isFinite(series.pointSize) ? series.pointSize! : 2 * (options.style.metrics ?? defaultChartMetrics).pointRadius);
      const drawPoint = series.type === 'scatter' || series.type === 'bubble' || ('showVertices' in series && !!series.showVertices);
      let lineStart = offset;
      const flush = () => {
        if (series.type === 'line' && points.length - lineStart > 1)
          lines.push({ offset: lineStart, end: points.length, color: series.color,
            width: series.lineWidth ?? (options.style.metrics ?? defaultChartMetrics).lineWidth, interpolation: series.interpolation });
        lineStart = points.length;
      };
      for (let index = 0; index < series.data.length; index++) {
        const point = requiredAt(series.data, index);
        if (!finitePoint(point)) { flush(); continue; }
        if (series.type === 'volume') {
          if (!Number.isFinite(point.intensity)) throw new RangeError('Expected a finite voxel intensity.');
          if (point.intensity! < (series.threshold ?? series.range[0])) continue;
        }
        if (series.type === 'vector') {
          const v = point.vector, s = series.scale ?? 1;
          if (!v || v.length !== 3 || !v.every(Number.isFinite) || !Number.isFinite(s)) throw new RangeError('Invalid vector.');
          extent.push({ x: point.x + s * v[0], y: point.y + s * v[1], z: point.z + s * v[2] });
        }
        if (surface) surface[index] = points.length;
        points.push(point);
        const diameter = series.type === 'bubble' ? size * Math.sqrt(point.magnitude!) : size;
        if (!Number.isFinite(diameter) || diameter < 0) throw new RangeError('Bubble magnitudes must be finite and nonnegative.');
        pointSeries.push({ id: series.id, name: series.name, index, size: diameter, color: series.color, drawPoint: drawPoint && diameter > 0 });
        if (drawPoint && diameter > 0) {
          const prior = sizeRanges.at(-1);
          if (prior && prior.offset >= offset && prior.size === diameter && prior.offset + prior.length === points.length - 1) prior.length++;
          else sizeRanges.push({ offset: points.length - 1, length: 1, size: diameter });
        }
      }
      flush();
      if (series.type === 'waterfall') {
        if (points.length - offset !== series.data.length) throw new RangeError('Waterfall samples must be finite.');
        waterfalls.push({ series, start: offset });
      }
      if (series.type === 'isosurface' || series.type === 'mesh') {
        const mesh = series.triangles;
        if (mesh.length % 3 || points.length - offset !== series.data.length || mesh.some(i => i >= series.data.length))
          throw new RangeError('Invalid triangle mesh.');
        for (let i = 0; i < mesh.length; i += 3) {
          faces.push({ a: offset + mesh[i]!, b: offset + mesh[i + 1]!, c: offset + mesh[i + 2]!,
            wireframe: !!series.wireframe, depth: 0, tone: 0, seriesId: series.id, iso: true, color: series.color, mesh: series.mesh, lowColor: series.lowColor });
        }
      }
      if (series.type === 'column' || series.type === 'volume' || series.type === 'vector') {
        let dx = 0, dy = 0;
        if (series.type === 'column') {
          const half = (series.widthRatio ?? presentationOf(options.style.metrics).barWidthRatio) / 2;
          dx = spacing(series.data, 'x') * half;
          dy = spacing(series.data, 'y') * half;
          for (let i = offset; i < points.length; i++) {
            const { x, y } = points[i]!, z = series.baseline ?? 0;
            extent.push({ x: x - dx, y: y - dy, z }, { x: x + dx, y: y + dy, z });
          }
        } else if (series.type === 'volume' && series.data.length) {
          extent.push(series.data[0]!, series.data[series.data.length - 1]!);
        }
        marks.push({ series, start: offset, end: points.length, dx, dy });
      }
      if (surface && series.type === 'surface') {
        const columns = series.columns;
        const add = (a: number, b: number, c: number) => {
          if (a >= 0 && b >= 0 && c >= 0) faces.push({ a, b, c, wireframe: !!series.wireframe, depth: 0, tone: 0, color: series.color, lowColor: series.lowColor, mesh: series.mesh });
        };
        for (let start = 0; start < surface.length - columns; start += columns) {
          for (let column = 0; column < columns - 1; column++) {
            const a = start + column, b = a + 1, c = a + columns, d = c + 1;
            add(surface[a]!, surface[b]!, surface[c]!);
            add(surface[b]!, surface[d]!, surface[c]!);
          }
        }
      }
      seriesOffsets.set(series.id, {
        offset,
        length: series.data.length,
        complete: !['bubble', 'column', 'vector', 'volume'].includes(series.type) && points.length - offset === series.data.length,
      });
    }
    const domain = extent.length ? points.concat(extent) : points;
    const xScale = spatialScale(domain, 'x', options.xAxis);
    const yScale = spatialScale(domain, 'y', options.yAxis);
    const zScale = spatialScale(domain, 'z', options.zAxis);
    this.points = points;
    this.marks = marks;
    this.waterfalls = waterfalls;
    this.pointSeries = pointSeries;
    this.lines = lines;
    this.faces = faces;
    this.sizeRanges = sizeRanges;
    this.seriesOffsets = seriesOffsets;
    this.xScale = xScale;
    this.yScale = yScale;
    this.zScale = zScale;
    this.fixedDomains = [options.xAxis, options.yAxis, options.zAxis].every(
      (axis) => Number.isFinite(axis?.min) && Number.isFinite(axis?.max),
    );
    if (this.positions.length !== this.points.length * 3) this.positions = new Float32Array(this.points.length * 3);
    for (let i = 0; i < this.points.length; i++) this.writePosition(i, requiredAt(this.points, i));
    for (const face of this.faces) face.tone = this.faceTone(face);
    this.revision++;
    this.positionChanges = [{ revision: this.revision, from: 0, to: this.points.length }];
  }

  tryUpdateRange(id: string, data: readonly SpatialPoint[], from: number, to: number): boolean {
    const location = this.seriesOffsets.get(id);
    if (
      !this.fixedDomains ||
      !location?.complete ||
      location.length !== data.length ||
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      from > to ||
      to > data.length
    )
      return false;
    for (let i = from; i < to; i++) if (!finitePoint(requiredAt(data, i))) return false;
    for (let i = from; i < to; i++) {
      const point = requiredAt(data, i);
      this.points[location.offset + i] = point;
      this.writePosition(location.offset + i, point);
    }
    if (this.faces.length) for (const face of this.faces) face.tone = this.faceTone(face);
    if (from !== to) {
      this.revision++;
      this.positionChanges.push({ revision: this.revision, from: location.offset + from, to: location.offset + to });
      if (this.positionChanges.length > 64) this.positionChanges.shift();
    }
    return true;
  }

  private faceTone({ a, b, c, iso }: { a: number; b: number; c: number; iso?: boolean }) {
    if (iso) {
      const d = (i: number, axis: number) => this.positions[i * 3 + axis]! - this.positions[a * 3 + axis]!;
      const x = d(b, 1) * d(c, 2) - d(b, 2) * d(c, 1);
      const y = d(b, 2) * d(c, 0) - d(b, 0) * d(c, 2);
      const z = d(b, 0) * d(c, 1) - d(b, 1) * d(c, 0);
      return Math.abs(x - 2 * y + z) / (Math.sqrt(6) * Math.hypot(x, y, z) || 1);
    }
    return Math.max(0, Math.min(1, ((this.positions[a * 3 + 1]! + this.positions[b * 3 + 1]! + this.positions[c * 3 + 1]!) / 3 + 1) / 2));
  }

  private writePosition(index: number, point: SpatialPoint): void {
    this.positions[index * 3] = this.xScale.toPixel(point.x);
    this.positions[index * 3 + 1] = this.zScale.toPixel(point.z);
    this.positions[index * 3 + 2] = this.yScale.toPixel(point.y);
  }

  /** Union changes since a renderer's revision; older/missing history requires a full upload. */
  public getPositionChanges(since: number): { from: number; to: number } {
    if (since === this.revision) return { from: 0, to: 0 };
    if (since < (this.positionChanges[0]?.revision ?? this.revision) - 1) return { from: 0, to: this.points.length };
    let from = this.points.length,
      to = 0;
    for (const change of this.positionChanges)
      if (change.revision > since) {
        from = Math.min(from, change.from);
        to = Math.max(to, change.to);
      }
    return { from: Math.min(from, to), to };
  }
}
