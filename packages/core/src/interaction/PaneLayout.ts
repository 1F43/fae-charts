/** Allocates space for panes and their axes within the chart viewport. */

export interface PaneArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PaneRange {
  min: number;
  max: number;
}

export interface PaneLayoutRequest {
  paneIndex: number;
  mainPaneBottom: number;
  paneAreaBottom: number;
  left: number;
  right: number;
  heights: readonly number[];
  gap: number;
}

export function getPaneArea(request: PaneLayoutRequest): PaneArea | null {
  const { paneIndex, mainPaneBottom, paneAreaBottom, left, right, heights, gap } = request;
  if (paneIndex < 0 || paneIndex >= heights.length) return null;
  const height = Math.max(0, Number(heights[paneIndex]) || 0);
  if (!height) return null;
  const top = paneTop(mainPaneBottom, heights, paneIndex, gap);
  const bottom = top + height;
  if (top >= paneAreaBottom || bottom <= mainPaneBottom) return null;
  return { left, top, right, bottom: Math.min(bottom, paneAreaBottom) };
}

export function getPaneIndexAtCoordinate(
  y: number,
  request: Omit<PaneLayoutRequest, 'paneIndex'>,
): number | null {
  for (let paneIndex = 0; paneIndex < request.heights.length; paneIndex += 1) {
    const area = getPaneArea({ ...request, paneIndex });
    if (area && y >= area.top && y <= area.bottom) return paneIndex;
  }
  return null;
}

export function isPaneRange(range: PaneRange | null | undefined): range is PaneRange {
  return !!range && Number.isFinite(range.min) && Number.isFinite(range.max) && range.max > range.min;
}

export function paneCoordinateToValue(area: PaneArea, range: PaneRange, y: number): number {
  const normalized = 1 - (y - area.top) / Math.max(1e-9, area.bottom - area.top);
  return range.min + normalized * (range.max - range.min);
}

export function panPaneRange(area: PaneArea, range: PaneRange, deltaY: number): PaneRange {
  const valueShift = (deltaY / Math.max(1, area.bottom - area.top)) * (range.max - range.min);
  return { min: range.min - valueShift, max: range.max - valueShift };
}

export function zoomPaneRangeAt(
  area: PaneArea,
  range: PaneRange,
  y: number,
  zoom: number,
): PaneRange {
  const normalized = 1 - (y - area.top) / Math.max(1, area.bottom - area.top);
  const valueAtY = range.min + normalized * (range.max - range.min);
  const nextRangeSize = (range.max - range.min) / Math.max(0.1, 1 + zoom);
  return {
    min: valueAtY - normalized * nextRangeSize,
    max: valueAtY + (1 - normalized) * nextRangeSize,
  };
}

export function scalePaneRangeFromDrag(
  area: PaneArea,
  startY: number,
  currentY: number,
  startRange: PaneRange,
  valueAtStartY: number,
): PaneRange {
  const height = Math.max(1, area.bottom - area.top);
  const zoom = Math.max(0.1, Math.min(10, Math.exp(-(currentY - startY) / Math.max(height * 0.5, 1))));
  const nextRangeSize = (startRange.max - startRange.min) / zoom;
  const normalized = 1 - (startY - area.top) / height;
  return {
    min: valueAtStartY - normalized * nextRangeSize,
    max: valueAtStartY + (1 - normalized) * nextRangeSize,
  };
}

export const INDICATOR_PANE_GAP = 4;

export function paneTop(mainPaneBottom: number, heights: readonly number[], paneIndex: number, gap: number): number {
  let top = mainPaneBottom + gap;
  for (let i = 0; i < paneIndex; i++) top += Math.max(0, Number(heights[i]) || 0) + gap;
  return top;
}

export function plotValueToCoordinate(price: number, range: PaneRange, area: { top: number; bottom: number }, forceZeroBaseline = false): number | null {
  if (!Number.isFinite(price)) return null;
  const min = forceZeroBaseline ? Math.min(range.min, 0) : range.min;
  const max = forceZeroBaseline ? Math.max(range.max, 0) : range.max;
  if (min === max) return (area.top + area.bottom) / 2;
  const normalized = (price - min) / (max - min);
  return area.bottom - normalized * (area.bottom - area.top);
}
