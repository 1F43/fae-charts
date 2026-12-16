/** Coordinates per-pane scale settings and range changes during chart interaction. */

import {
  getPaneArea, getPaneIndexAtCoordinate, isPaneRange, paneCoordinateToValue,
  panPaneRange, plotValueToCoordinate, scalePaneRangeFromDrag, zoomPaneRangeAt,
  type PaneLayoutRequest, type PaneRange,
} from './PaneLayout.js';

/** Retained pane ranges and gestures. The host supplies current numeric geometry. */
export class PaneScaleController {
  private readonly manualRanges = new Map<number, PaneRange>();
  private readonly resolvedRanges = new Map<number, PaneRange>();
  private scaleStart: { paneIndex: number; y: number; range: PaneRange; valueAtY: number } | null = null;
  private paneCount: number | null = null;
  private paneKeys: readonly string[] | null = null;

  constructor(private readonly layout: () => Omit<PaneLayoutRequest, 'paneIndex'>) {}

  area(paneIndex: number) {
    return getPaneArea({ ...this.layout(), paneIndex });
  }

  indexAt(y: number): number | null {
    return getPaneIndexAtCoordinate(y, this.layout());
  }

  nearestIndex(y: number): number | null {
    let nearest: number | null = null;
    let distance = Infinity;
    for (let index = 0; index < this.layout().heights.length; index++) {
      const area = this.area(index);
      if (!area) continue;
      const next = y < area.top ? area.top - y : y > area.bottom ? y - area.bottom : 0;
      if (next < distance) { nearest = index; distance = next; }
    }
    return nearest;
  }

  manualRange(paneIndex: number): PaneRange | null {
    const range = this.manualRanges.get(paneIndex);
    return range ? { ...range } : null;
  }

  range(paneIndex: number): PaneRange | null {
    const range = this.manualRanges.get(paneIndex) ?? this.resolvedRanges.get(paneIndex);
    return range ? { ...range } : null;
  }

  private interactionRange(paneIndex: number): PaneRange | null {
    const range = this.range(paneIndex);
    if (range) return range;
    const area = this.area(paneIndex);
    return area ? { min: 0, max: Math.max(1, area.bottom - area.top) } : null;
  }

  valueToCoordinate(paneIndex: number, value: number): number | null {
    const area = this.area(paneIndex);
    const range = this.interactionRange(paneIndex);
    return area && range ? plotValueToCoordinate(value, range, area) : null;
  }

  coordinateToValue(paneIndex: number, y: number): number | null {
    const area = this.area(paneIndex);
    const range = this.interactionRange(paneIndex);
    return area && range ? paneCoordinateToValue(area, range, y) : null;
  }

  setResolvedRange(paneIndex: number, range: PaneRange): void {
    if (isPaneRange(range)) this.resolvedRanges.set(paneIndex, { min: range.min, max: range.max });
  }

  private setManualRange(paneIndex: number, range: PaneRange): void {
    if (!isPaneRange(range)) return;
    this.manualRanges.set(paneIndex, { min: range.min, max: range.max });
    this.setResolvedRange(paneIndex, range);
  }

  pan(paneIndex: number, dy: number): boolean {
    const area = this.area(paneIndex);
    const range = this.interactionRange(paneIndex);
    if (!area || !range) return false;
    this.setManualRange(paneIndex, panPaneRange(area, range, dy));
    return true;
  }

  startScale(paneIndex: number, y: number): boolean {
    const range = this.interactionRange(paneIndex);
    const valueAtY = this.coordinateToValue(paneIndex, y);
    if (!range || valueAtY === null) return false;
    this.scaleStart = { paneIndex, y, range: { ...range }, valueAtY };
    return true;
  }

  scaleTo(paneIndex: number, y: number): boolean {
    const area = this.area(paneIndex);
    const start = this.scaleStart;
    if (!area || !start || start.paneIndex !== paneIndex) return false;
    this.setManualRange(paneIndex, scalePaneRangeFromDrag(area, start.y, y, start.range, start.valueAtY));
    return true;
  }

  endScale(): void { this.scaleStart = null; }

  zoomAt(paneIndex: number, y: number, zoom: number): boolean {
    const area = this.area(paneIndex);
    const range = this.interactionRange(paneIndex);
    if (!area || !range) return false;
    this.setManualRange(paneIndex, zoomPaneRangeAt(area, range, y, zoom));
    return true;
  }

  setKeys(keys: readonly string[]): void {
    if (keys.length === this.paneKeys?.length && keys.every((key, index) => key === this.paneKeys![index])) return;
    if (new Set(keys).size !== keys.length) throw new Error('Pane keys must be unique');
    const previous = this.paneKeys;
    for (const ranges of [this.manualRanges, this.resolvedRanges]) {
      const retained = new Map(previous?.map((key, index) => [key, ranges.get(index)] as const));
      ranges.clear();
      keys.forEach((key, index) => { const range = retained.get(key); if (range) ranges.set(index, range); });
    }
    this.endScale();
    this.paneKeys = keys.slice();
    this.paneCount = keys.length;
  }

  prune(paneCount: number): void {
    // Ranges are keyed by position. Fewer panes means a pane was removed and the
    // panes after it moved up, so retained ranges no longer belong to them.
    if (this.paneCount !== null && paneCount < this.paneCount) {
      this.manualRanges.clear();
      this.resolvedRanges.clear();
      this.endScale();
    }
    this.paneCount = paneCount;
    for (const ranges of [this.manualRanges, this.resolvedRanges]) {
      for (const index of ranges.keys()) if (index >= paneCount) ranges.delete(index);
    }
    if (this.scaleStart && this.scaleStart.paneIndex >= paneCount) this.endScale();
  }

  reset(): void { this.manualRanges.clear(); this.endScale(); }
  dispose(): void { this.reset(); this.resolvedRanges.clear(); this.paneKeys = null; }
}
