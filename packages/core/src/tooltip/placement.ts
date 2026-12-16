/** Provides placement for tooltip. */

export interface TooltipBounds { left: number; top: number; right: number; bottom: number }

export function placeChartTooltip(x: number, y: number, width: number, height: number, bounds: TooltipBounds,
  offset: number, pointerX = x, pointerY = y): [number, number] {
  const { left, top, right, bottom } = bounds;
  const after = Math.max(x, pointerX) + offset;
  const before = Math.min(x, pointerX) - offset - width;
  const maxX = Math.max(left, right - width), maxY = Math.max(top, bottom - height);
  if (after <= maxX || before >= left)
    return [after <= maxX ? after : before, Math.max(top, Math.min(maxY, y - height / 2))];
  const column = pointerX < (left + right) / 2 ? maxX : left;
  const row = pointerY < (top + bottom) / 2 ? maxY : top;
  return [column, row];
}
