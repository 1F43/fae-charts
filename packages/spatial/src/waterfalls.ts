/** Provides waterfalls for spatial. */

import { canvasColors, defaultChartMetrics, presentationOf, renderColorWithAlpha, smoothLine, type RenderContext } from '@fae-suite/charts-core';
import type { SpatialPointBuffer } from './SpatialPointBuffer.js';
import type { SpatialProjection } from './SpatialProjection.js';
import type { SpatialChartStyle } from './SpatialChartTypes.js';
import { projectPoint } from './SpatialMath.js';

export function drawWaterfalls(ctx: RenderContext, buffer: SpatialPointBuffer, view: SpatialProjection, style: SpatialChartStyle) {
  if (!buffer.waterfalls.length) return;
  const metrics = style.metrics ?? defaultChartMetrics;
  const alpha = presentationOf(metrics).areaOpacity;
  const base = (i: number) => projectPoint(view.matrix, buffer.positions[i * 3]!, -1, buffer.positions[i * 3 + 2]!, view.width, view.height);
  for (const { series, start } of buffer.waterfalls) {
    const { columns, data } = series;
    const n = data.length / columns;
    const low = series.lowColor ?? `var(--chart-waterfall-start, ${canvasColors.auxiliary})`;
    const high = series.color ?? `var(--chart-waterfall-end, ${canvasColors.accent})`;
    const reverse = base(start).depth < base(start + data.length - columns).depth;
    for (let i = 0; i < n; i++) {
      const row = reverse ? n - 1 - i : i;
      const first = start + row * columns;
      const points: { x: number; y: number }[] = [];
      for (let j = first * 3; j < (first + columns) * 3; j += 3) {
        if (!Number.isFinite(view.geometryDepths[j / 3])) break;
        points.push({ x: view.points[j]!, y: view.points[j + 1]! });
      }
      if (points.length !== columns) continue;
      const path = series.interpolation === 'linear' ? points : smoothLine(points, true);
      const color = `color-mix(in oklab, ${high} ${100 * row / (n - 1)}%, ${low})`;
      if (!series.wireframe) ctx.drawPath([base(first), ...path, base(first + columns - 1)], {
        closed: true, fillColor: { kind: 'linear-gradient', x0: 0, y0: 0, x1: 0, y1: 1,
          stops: [{ offset: 0, color: renderColorWithAlpha(color, alpha) }, { offset: 1, color: style.backgroundColor }] },
      });
      ctx.drawPath(path, { strokeColor: color, strokeWidth: series.lineWidth ?? metrics.gridStrokeWidth, join: 'round', cap: 'round' });
    }
  }
}
