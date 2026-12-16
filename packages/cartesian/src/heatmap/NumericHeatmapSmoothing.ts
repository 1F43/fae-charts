/** Provides numeric heatmap smoothing for heatmap. */

import { type RenderPaint, parseRenderColor } from '@fae-suite/charts-core';
import { heatmapPercent } from './NumericHeatmapColorMapping.js';
import type { NumericHeatmapStyle } from './NumericHeatmapTypes.js';

export interface HeatmapPaintCell {
  left: number; top: number; right: number; bottom: number;
  sign: number;
  color: string;
}

function blend(a: string, b: string, amount: number): string {
  const first = parseRenderColor(a);
  const second = parseRenderColor(b);
  const mix = (index: 0 | 1 | 2 | 3) => first[index] * (1 - amount) + second[index] * amount;
  return `rgba(${Math.round(mix(0))}, ${Math.round(mix(1))}, ${Math.round(mix(2))}, ${mix(3).toFixed(3)})`;
}

/** Color-only interpolation. Never joins different columns, signs or missing rows. */
export function smoothHeatmapPaints(cells: readonly HeatmapPaintCell[], style: NumericHeatmapStyle): Map<HeatmapPaintCell, RenderPaint> {
  // Frame-local, capped reuse avoids repeated color parsing/gradient allocation
  // across repeated grid rows without retaining user data between frames.
  const blends = new Map<string, string>();
  const gradients = new Map<string, RenderPaint>();
  const colorIds = new Map<string, number>();
  const colorId = (color: string) => {
    const existing = colorIds.get(color);
    if (existing !== undefined) return existing;
    const id = colorIds.size;
    colorIds.set(color, id);
    return id;
  };
  const mixed = (a: string, b: string, amount: number) => {
    if (a === b) return a;
    const key = `${colorId(a)}:${colorId(b)}:${amount}`;
    const existing = blends.get(key);
    if (existing) return existing;
    const result = blend(a, b, amount);
    if (blends.size < 1024) blends.set(key, result);
    return result;
  };
  const columns = new Map<string, HeatmapPaintCell[]>();
  for (const cell of cells) {
    const key = `${cell.left}:${cell.right}:${cell.sign}`;
    const column = columns.get(key);
    if (column) column.push(cell);
    else columns.set(key, [cell]);
  }
  const paints = new Map<HeatmapPaintCell, RenderPaint>();
  for (const column of columns.values()) {
    column.sort((a, b) => a.top - b.top);
    for (let index = 0; index < column.length; index += 1) {
      const cell = column[index]!;
      const previous = column[index - 1];
      const next = column[index + 1];
      const strength = style.smoothing === 'auto'
        ? heatmapPercent(74.7 - 6 * (cell.bottom - cell.top))
        : heatmapPercent(style.smoothingAmount);
      if (strength === 0) continue;
      const before = previous && Math.abs(previous.bottom - cell.top) < 1e-7
        ? mixed(cell.color, previous.color, strength / 2) : cell.color;
      const after = next && Math.abs(cell.bottom - next.top) < 1e-7
        ? mixed(cell.color, next.color, strength / 2) : cell.color;
      if (before === cell.color && after === cell.color) continue;
      const key = `${colorId(before)}:${colorId(cell.color)}:${colorId(after)}`;
      let paint = gradients.get(key);
      if (!paint) {
        paint = { kind: 'linear-gradient', coordinates: 'relative', x0: 0, y0: 0, x1: 0, y1: 1,
          stops: [{ offset: 0, color: before }, { offset: 0.5, color: cell.color }, { offset: 1, color: after }] };
        if (gradients.size < 1024) gradients.set(key, paint);
      }
      paints.set(cell, paint);
    }
  }
  return paints;
}
