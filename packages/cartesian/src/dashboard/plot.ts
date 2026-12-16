/** Provides bounds, first, and values for plot. */

import { defaultChartMetrics, formatChartValue, type ChartWindows, NumericScale, numericTickPlan, resolveNumericDomain,
  snapPlotCoordinate, fitChartLabel, badgeIntersects, presentationOf, type BadgeBounds } from '@fae-suite/charts-core';
import { datum, type Axis, type DashboardOption, type Point, type Series } from './model.js';
import type { DashboardStyle } from './style.js';

export type Bounds = { left: number; top: number; right: number; bottom: number };
export const first = <T>(value: T | T[] | undefined) => Array.isArray(value) ? value[0] : value;
export const values = (series: Series, index: number) => {
  const v = datum(series.data![index]!).value;
  return Array.isArray(v) ? v : [index, v ?? NaN];
};

function scale(axis: Axis, window: ChartWindows['x'], maxDecimalPlaces?: number) {
  const keys = axis.data ?? [];
  const categories = new Map(keys.map((key, i) => [key, i]));
  const category = axis.type === 'category', log = axis.type === 'log';
  const gap = axis.boundaryGap === false && keys.length > 1 ? 0 : .5;
  let min = Infinity, max = -Infinity, ticks: number[] = [];
  const projection = new NumericScale(log ? 'log' : 'linear', log ? { min: 1, max: 10 } : undefined);
  const numeric = (value: number | string) => typeof value === 'string' && category ? categories.get(value) ?? NaN : Number(value);
  function include(n: number) {
    if (!Number.isFinite(n) || (log && n <= 0)) return;
    min = Math.min(n, min);
    max = Math.max(n, max);
  }
  function finish(divisions: number) {
    if (category) {
      min = -gap;
      max = Math.max(1, keys.length) - 1 + gap;
    } else {
      const extent = resolveNumericDomain([min, max], { type: projection.type, includeZero: !axis.scale && !log });
      const limit = (bound: typeof axis.min) => typeof bound === 'function' ? bound(extent) : bound;
      const domain = resolveNumericDomain([extent.min, extent.max], { type: projection.type, min: limit(axis.min), max: limit(axis.max) });
      if (log) {
        min = axis.min != null ? domain.min : 10 ** Math.floor(Math.log10(domain.min));
        max = axis.max != null ? domain.max : 10 ** Math.ceil(Math.log10(domain.max));
      } else {
        const plan = numericTickPlan(domain, divisions, { min: axis.min != null, max: axis.max != null });
        min = plan.min; max = plan.max; ticks = plan.values;
      }
    }
    projection.setDomain(min, max);
    if (window.min !== 0 || window.max !== 100) {
      projection.setRange(0, 100);
      min = projection.fromPixel(window.min); max = projection.fromPixel(window.max);
      projection.setDomain(min, max);
      if (!category && !log) ticks = numericTickPlan({ min, max }, divisions, { min: true, max: true }).values;
    }
    if (log) ticks = projection.ticks(divisions);
    if (category) {
      const step = Math.max(1, Math.ceil((max - min) / Math.max(1, divisions * 2)));
      ticks = keys.flatMap((_, i) => i >= min && i <= max && i % step === 0 ? [i] : []);
    }
  }
  function range(from: number, to: number) {
    if (axis.inverse) projection.setRange(to, from);
    else projection.setRange(from, to);
  }
  const pixel = (v: number | string) => projection.toPixel(numeric(v));
  function format(n: number) {
    const key = category ? keys[Math.round(n)] ?? '' : formatChartValue(n, undefined, maxDecimalPlaces);
    const fmt = axis.axisLabel?.formatter;
    return typeof fmt === 'function' ? fmt(key) : fmt?.replace('{value}', key) ?? key;
  }
  const label = (p: number) => format(projection.fromPixel(p));
  const lines = () => category && gap
    ? keys.flatMap((_, i) => i - gap >= min && i - gap <= max ? [i - gap] : []).concat(max)
    : ticks;
  return { axis, category, include, numeric, finish, range, pixel, label, format, lines,
    value: (p: number) => projection.fromPixel(p), ticks: () => ticks, size: () => Math.abs(pixel(1) - pixel(0)) };
}

export function layout(option: DashboardOption, series: Series[], style: DashboardStyle,
    width: number, height: number, windows: ChartWindows, ctx: CanvasRenderingContext2D) {
  const xAxis = first(option.xAxis), yAxis = first(option.yAxis);
  const cartesian = !!xAxis && !!yAxis;
  const horizontal = yAxis?.type === 'category';
  const grid = option.grid, font = style.fontSize;
  const yRight = yAxis?.position === 'right', xTop = xAxis?.position === 'top';
  const x = scale(xAxis ?? { min: 0, max: 100 }, windows.x, option.maxDecimalPlaces);
  const y = scale(yAxis ?? { min: 0, max: 100 }, windows.y, option.maxDecimalPlaces);
  const coord = (pair: (string | number)[]): Point => [x.pixel(pair[0]!), y.pixel(pair[1]!)];
  function plotRows(layers: Series[], cached?: { point: Point; base: number }[][]) {
    const totals = new Map<string, Map<number, number>>();
    return layers.map((layer, index) => {
      const out = cached?.[index] ?? [];
      if (!cartesian || option.legend?.selected?.[layer.name ?? ''] === false) return out;
      const xs = layer.encode?.x ?? 0, ys = layer.encode?.y ?? 1;
      for (let i = 0; i < (layer.data?.length ?? 0); i++) {
        const v = values(layer, i);
        const row = out[i] ??= { point: [0, 0], base: 0 };
        const { point } = row;
        point[0] = x.numeric(v[first(xs)!]!);
        point[1] = y.numeric(v[first(ys)!]!);
        const dim = horizontal ? 0 : 1;
        let base = layer.areaStyle?.origin ?? 0;
        const position = point[horizontal ? 1 : 0];
        if (layer.stack && Number.isFinite(position) && Number.isFinite(point[dim])) {
          const key = layer.stack + (layer.stackStrategy === 'all' || point[dim] >= 0 ? '+' : '-');
          let sums = totals.get(key);
          if (!sums) totals.set(key, sums = new Map());
          base = sums.get(position) ?? 0;
          sums.set(position, point[dim] += base);
        }
        if (!cached) {
          x.include(point[0]); y.include(point[1]);
          if (Array.isArray(xs)) for (const j of xs) x.include(x.numeric(v[j]!));
          if (Array.isArray(ys)) for (const j of ys) y.include(y.numeric(v[j]!));
        }
        row.base = base;
      }
      return out;
    });
  }
  const rows = plotRows(series);
  const metrics = style.metrics ?? defaultChartMetrics;
  const p = presentationOf(metrics);
  const xCount = Math.min(5, Math.max(2, Math.floor(width / p.tickSpacingX)));
  const yCount = Math.min(5, Math.max(2, Math.floor(height / p.tickSpacingY)));
  x.finish(xCount); y.finish(yCount);
  const gap = metrics.axisLabelGap;
  const measure = (text: string) => ctx.measureText(text).width;
  const labelWidth = Math.min(width * .28, Math.max(0, ...y.ticks().map(n => measure(y.format(n)))));
  const wide = cartesian ? gap + labelWidth + gap/2 : 0;
  const edgeWidth = (last: boolean) => {
    if (!cartesian || x.category && x.axis.boundaryGap !== false) return 0;
    const tick = x.ticks().at(last !== !!x.axis.inverse ? -1 : 0);
    return tick == null ? 0 : Math.min(width / 8, measure(x.format(tick))/2 + gap/2);
  };
  const edgeHeight = cartesian && (!y.category || y.axis.boundaryGap === false) ? font/2 : 0;
  const high = cartesian ? font + gap : 0;
  const pad = (side: string) => cartesian ? Number(grid?.[side] ?? p.plotPadding) : 0;
  const left = Math.min(width / 2, pad('left') + (yRight ? edgeWidth(false) : wide));
  const right = Math.max(left + 1, width - pad('right') - (yRight ? wide : edgeWidth(true)));
  const top = Math.min(height / 2, pad('top') + (xTop ? high : edgeHeight));
  const bottom = Math.max(top + 1, height - pad('bottom') - (xTop ? edgeHeight : high));
  const bounds = { width, height, left, right, top, bottom };
  const labels: BadgeBounds[] = [];
  x.range(left, right); y.range(bottom, top);
  function axes(ctx: CanvasRenderingContext2D) {
    labels.length = 0;
    ctx.save();
    ctx.fillStyle = style.muted;
    const ratio = ctx.getTransform().a;
    const snap = (value: number, stroke: number) =>
      snapPlotCoordinate(Math.round(value * 2 * ratio) / (2 * ratio), stroke, ratio);
    for (const axis of [x, y]) {
      const across = axis === x;
      if (axis.axis.splitLine?.show !== false && metrics.gridStrokeWidth > 0) {
        ctx.setLineDash(metrics.gridDash);
        ctx.strokeStyle = style.grid;
        ctx.lineWidth = metrics.gridStrokeWidth;
        ctx.beginPath();
        for (const tick of axis.lines()) {
          const at = snap(axis.pixel(tick), metrics.gridStrokeWidth);
          ctx.moveTo(across ? at : left, across ? top : at);
          ctx.lineTo(across ? at : right, across ? bottom : at);
        }
        ctx.stroke();
      }
    }
    for (const axis of [x, y]) {
      const across = axis === x;
      if (metrics.axisStrokeWidth > 0) {
        const other = across ? y : x;
        const offset = across ? xTop ? top : bottom : yRight ? right : left;
        const zero = other.category ? NaN : other.pixel(0);
        const at = snap(zero >= (across ? top : left) && zero <= (across ? bottom : right) ? zero : offset, metrics.axisStrokeWidth);
        ctx.setLineDash([]); ctx.lineWidth = metrics.axisStrokeWidth; ctx.strokeStyle = style.border;
        ctx.beginPath(); ctx.moveTo(across ? left : at, across ? at : top);
        ctx.lineTo(across ? right : at, across ? at : bottom); ctx.stroke();
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const limit = across ? (axis.category ? Math.min(width / 2, axis.size() - gap) : width / 4) : labelWidth;
      let previous: BadgeBounds | undefined;
      for (const tick of axis.ticks()) {
        const at = axis.pixel(tick);
        const text = fitChartLabel(axis.format(tick), limit, measure);
        const w = measure(text);
        const center = across ? Math.max(w / 2, Math.min(width - w / 2, at)) : yRight ? right + gap + w/2 : left - gap - w/2;
        const row = across ? xTop ? top - gap - font/2 : bottom + gap + font/2 : at;
        const box = { x: center - w / 2, y: row - font / 2, width: w, height: font };
        if (previous && badgeIntersects(previous, box, p.labelGap)) continue;
        ctx.fillText(text, center, row);
        labels.push(box); previous = box;
      }
    }
    ctx.restore();
  }
  return { bounds, x, y, coord, axes, rows, plotRows, horizontal, cartesian, labels };
}
export type Plot = ReturnType<typeof layout>;
