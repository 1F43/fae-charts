/** Connects spatial frame, spatial chart types, and spatial point buffer for spatial marks. */

import type { SpatialFrame } from './SpatialFrame.js';
import {
  canvasColors, chartAppearanceKeys as keys, containsLassoPoint, defaultChartMetrics, defaultMarkRadius,
  roundedPolygon, markPaint, percentage, presentationOf, renderColorWithAlpha, type ChartPoint, type ChartSelectionIndex, type RenderContext,
} from '@fae-suite/charts-core';
import type { SpatialChartStyle, SpatialVolumeSeries } from './SpatialChartTypes.js';
import type { SpatialPointBuffer } from './SpatialPointBuffer.js';
import type { SpatialProjection } from './SpatialProjection.js';
import { drawVolume } from './GpuVolume.js';
import { projectPoint } from './SpatialMath.js';

type Face = { points: ChartPoint[]; depth: number; index: number; color: string; edge?: string };

export class SpatialMarks {
  volumeBackend: 'gpu' | 'voxels' | undefined;
  private readonly regular = new WeakMap<SpatialVolumeSeries['data'], boolean>();

  private isRegular(series: SpatialVolumeSeries) {
    const { data, dimensions: [nx, ny, nz] } = series;
    const prior = this.regular.get(data);
    if (prior !== undefined) return prior;
    const min = data[0]!, max = data[data.length - 1]!;
    const linear = (v: number, a: number, b: number, i: number, n: number) =>
      Math.abs(v - (a + (b - a) * i / (n - 1))) <= 1e-6 * Math.abs(b - a) && b > a;
    const regular = data.every((p, i) => linear(p.x, min.x, max.x, i % nx, nx)
      && linear(p.y, min.y, max.y, Math.floor(i / nx) % ny, ny)
      && linear(p.z, min.z, max.z, Math.floor(i / (nx * ny)), nz));
    this.regular.set(data, regular);
    return regular;
  }

  highlight(context: RenderContext, index: number, style: SpatialChartStyle) {
    let matched = false;
    for (const face of this.faces) if (face.index === index) {
      matched = true;
      const paint = markPaint(face.color, style.backgroundColor, true, style.metrics);
      context.drawPath(face.points, { closed: true, ...paint, strokeColor: style.hoverColor, join: 'round' });
    }
    return matched;
  }

  private readonly arrows: { x: number; y: number; dx: number; dy: number; index: number }[] = [];
  private readonly faces: Face[] = [];
  private readonly order: number[] = [];

  clear() { this.faces.length = this.arrows.length = 0; }

  pick(x: number, y: number, radius: number) {
    for (let i = this.faces.length - 1; i >= 0; i--) {
      const face = this.faces[i]!;
      if (containsLassoPoint(face.points, x, y)) return face.index;
    }
    let hit = -1, distance = radius * radius;
    for (const arrow of this.arrows) {
      const { dx, dy } = arrow, u = x - arrow.x, v = y - arrow.y;
      const t = Math.max(0, Math.min(1, (dx * u + dy * v) / (dx * dx + dy * dy)));
      const d = (u - dx * t) ** 2 + (v - dy * t) ** 2;
      if (d <= distance) { distance = d; hit = arrow.index; }
    }
    return hit;
  }

  draw(context: RenderContext, buffer: SpatialPointBuffer, view: SpatialProjection, style: SpatialChartStyle, selected: ChartSelectionIndex, progress = 1, frame?: SpatialFrame) {
    this.clear();
    this.volumeBackend = undefined;
    const metrics = style.metrics ?? defaultChartMetrics, theme = presentationOf(metrics);
    const project = (x: number, y: number, z: number) => projectPoint(view.matrix, buffer.xScale.toPixel(x),
      buffer.zScale.toPixel(z), buffer.yScale.toPixel(y), view.width, view.height);
    const points = frame?.vertices ?? view.points;
    const data = frame?.marks ?? buffer.points;
    for (const { series, start, end, dx, dy } of buffer.marks) {
      if (series.type === 'column') {
        const base = series.color ?? `var(${keys.spatialColumn}, ${canvasColors.accent})`;
        const edge = series.mesh ? renderColorWithAlpha(`var(${keys.spatialSurfaceEdge}, ${canvasColors.border})`, theme.spatialMeshOpacity) : undefined;
        const shade = `color-mix(in srgb, ${style.backgroundColor} ${percentage(theme.spatialColumnShade)}, ${base})`;
        const cap = `color-mix(in srgb, ${style.textColor} ${percentage(theme.spatialColumnHighlight)}, ${base})`;
        for (let i = start; i < end; i++) {
          const { x, y, z } = data[i]!, bottom = series.baseline ?? 0;
          if (z === bottom) continue;
          const ring = (h: number) => [project(x - dx, y - dy, h), project(x + dx, y - dy, h),
            project(x + dx, y + dy, h), project(x - dx, y + dy, h)];
          const a = ring(bottom), b = ring(progress === 1 ? z : bottom + (z - bottom) * progress);
          const face = (vertices: ReturnType<typeof ring>, color: string) => {
            if (vertices.every(v => v.x < 0) || vertices.every(v => v.x > view.width) ||
                vertices.every(v => v.y < 0) || vertices.every(v => v.y > view.height) ||
                vertices.some(v => !Number.isFinite(v.depth) || v.depth < -1 || v.depth >= 1)) return;
            const depth = vertices.reduce((sum, v) => sum + v.depth, 0) / vertices.length;
            this.faces.push({ points: roundedPolygon(vertices, style.markRadius ?? defaultMarkRadius), depth, index: i, color, edge });
          };
          face(a, shade);
          face(b, cap);
          for (let side = 0; side < 4; side++) {
            const next = (side + 1) % 4;
            face([a[side]!, a[next]!, b[next]!, b[side]!], side % 2 ? shade : base);
          }
        }
        continue;
      }
      if (series.type === 'volume') {
        const first = series.data[0]!, last = series.data[series.data.length - 1]!;
        const corner = (p: typeof first) => [buffer.xScale.toPixel(p.x), buffer.zScale.toPixel(p.z), buffer.yScale.toPixel(p.y)] as const;
        if (series.renderer !== 'voxels' && this.isRegular(series) && drawVolume(context, {
          data: series.data, dimensions: series.dimensions, range: series.range, matrix: view.matrix,
          lower: corner(first), upper: corner(last), opacity: series.opacity ?? theme.spatialVolumeOpacity,
          threshold: series.threshold ?? series.range[0], samples: series.raySteps ?? theme.spatialRaySteps,
          low: series.lowColor ?? `var(${keys.spatialVolumeLow}, ${canvasColors.auxiliary})`,
          high: series.color ?? `var(${keys.spatialVolumeHigh}, ${canvasColors.accent})`,
        })) {
          this.volumeBackend = 'gpu';
          continue;
        }
        this.volumeBackend = 'voxels';
        view.ensureVolume(buffer);
      }
      const order = this.order;
      order.length = 0;
      const depthAt = series.type === 'vector' ? (i: number) => view.geometryDepths[i]! : (i: number) => points[i * 3 + 2]!;
      for (let i = start; i < end; i++) if (Number.isFinite(depthAt(i))) order.push(i);
      order.sort((a, b) => depthAt(b) - depthAt(a));
      if (series.type === 'volume') {
        const [min, max] = series.range;
        const opacity = series.opacity ?? theme.spatialVolumeOpacity;
        const low = series.lowColor ?? `var(${keys.spatialVolumeLow}, ${canvasColors.auxiliary})`;
        const high = series.color ?? `var(${keys.spatialVolumeHigh}, ${canvasColors.accent})`;
        const palette: string[] = [];
        const cell = 2 / Math.max(1, Math.min(...series.dimensions) - 1);
        const radius = cell * (series.radiusScale ?? theme.spatialVoxelRadius);
        const m = view.matrix;
        const scale = radius * view.width * Math.hypot(m[0]!, m[4]!, m[8]!) / 2;
        for (const i of order) {
          const value = data[i]!.intensity!;
          const t = max === min ? 1 : Math.max(0, Math.min(1, (value - min) / (max - min)));
          const level = Math.round(t * 63);
          if (!level) continue;
          const fillColor = palette[level] ??= renderColorWithAlpha(
            `color-mix(in srgb, ${high} ${percentage(level / 63)}, ${low})`, opacity * level / 63);
          const v = i * 3;
          const w = m[3]! * buffer.positions[v]! + m[7]! * buffer.positions[v + 1]! + m[11]! * buffer.positions[v + 2]! + m[15]!;
          if (w > 0) context.drawCircle(points[v]!, points[v + 1]!, scale / w, { fillColor });
        }
      } else {
        const color = series.color ?? `var(${keys.spatialVector}, ${canvasColors.accent})`;
        const scale = (series.scale ?? 1) * progress;
        for (const i of order) {
          const p = data[i]!, v = p.vector!;
          const tip = project(p.x + scale * v[0], p.y + scale * v[1], p.z + scale * v[2]);
          const x = points[i * 3]!, y = points[i * 3 + 1]!;
          const length = Math.hypot(tip.x - x, tip.y - y);
          if (!length || tip.depth < -1 || tip.depth >= 1) continue;
          this.arrows.push({ x, y, dx: tip.x - x, dy: tip.y - y, index: i });
          const ux = (tip.x - x) / length, uy = (tip.y - y) / length;
          const head = Math.min(length / 2, series.arrowSize ?? theme.spatialArrowSize);
          const side = head * theme.spatialVectorHeadRatio;
          const bx = tip.x - head * ux, by = tip.y - head * uy;
          context.drawLine(x, y, bx, by, { color, strokeWidth: series.lineWidth ?? metrics.lineWidth, cap: 'round' });
          context.drawPath([tip, { x: bx + side * uy, y: by - side * ux }, { x: bx - side * uy, y: by + side * ux }],
            { closed: true, fillColor: color });
        }
      }
    }
    this.faces.sort((a, b) => b.depth - a.depth);
    for (const face of this.faces) {
      const series = buffer.pointSeries[face.index];
      const active = series && selected.get(series.id)?.has(series.index);
      context.drawPath(face.points, {
        closed: true, fillColor: active ? markPaint(face.color, style.backgroundColor, true, metrics).fillColor : face.color,
        strokeColor: active ? style.hoverColor : face.edge ?? face.color,
        strokeWidth: active ? metrics.markHoverStrokeWidth : metrics.markStrokeWidth, join: 'round',
      });
    }
  }
}
