/** Defines chart panes fields for count, ratios, and gap. */

export function sharedAxisGutters(changed: () => void) {
  const panes = new Map<number, { left: number; right: number }>();
  const widths = { left: 0, right: 0 };
  return {
    reset() { panes.clear(); widths.left = widths.right = 0; },
    measure(left: number, right: number, pane = 0) {
      const previous = panes.get(pane);
      if (previous?.left === left && previous.right === right) return widths;
      panes.set(pane, { left, right });
      let nextLeft = 0, nextRight = 0;
      for (const size of panes.values()) {
        nextLeft = Math.max(nextLeft, size.left);
        nextRight = Math.max(nextRight, size.right);
      }
      if (widths.left !== nextLeft || widths.right !== nextRight) {
        widths.left = nextLeft;
        widths.right = nextRight;
        changed();
      }
      return widths;
    },
  };
}

export interface PaneLayoutOptions {
  height: number;
  count: number;
  ratios: readonly number[];
  gap: number;
  mainMinimum?: number;
  paneMinimum?: number;
  lastPaneHeight?: number;
  resized?: boolean;
}

export function normalizePaneRatios(next: readonly number[], expectedLength: number): number[] {
  if (expectedLength === 1) return [1];
  const safe = next
    .slice(0, expectedLength)
    .map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  while (safe.length < expectedLength) {
    safe.push(safe.length === 0 ? 0.75 : 0.25);
  }
  const total = safe.reduce((sum, value) => sum + value, 0);
  if (total <= 0) {
    return Array.from({ length: expectedLength }, (_, i) => (i === 0 ? 0.75 : 0.25 / Math.max(1, expectedLength - 1)));
  }
  return safe.map((value) => value / total);
}

function minimums(availableHeight: number, count: number, options: PaneLayoutOptions): number[] {
  if (count <= 0) return [];
  const { mainMinimum = 0, paneMinimum = 0 } = options;
  const base: number[] = Array.from({ length: count }, (_, index) =>
    Math.max(0, Math.floor(index === 0 ? mainMinimum : paneMinimum)),
  );
  if (count === options.count && count > 1 && options.lastPaneHeight) base[count - 1] = Math.min(paneMinimum, options.lastPaneHeight);
  const baseTotal = base.reduce((sum, value) => sum + value, 0);
  if (availableHeight <= 0) return base.map(() => 0);
  if (baseTotal <= availableHeight) return base;
  const scaled = base.map((value) => Math.floor((value / baseTotal) * availableHeight));
  const assigned = scaled.reduce((sum, value) => sum + value, 0);
  let remainder = Math.max(0, availableHeight - assigned);
  let cursor = 0;
  while (remainder > 0 && scaled.length > 0) {
    scaled[cursor % scaled.length]! += 1;
    remainder -= 1;
    cursor += 1;
  }
  return scaled;
}

export function layoutChartPanes(options: PaneLayoutOptions) {
  if (!Number.isSafeInteger(options.count) || options.count < 1 ||
      ![options.gap, options.mainMinimum ?? 0, options.paneMinimum ?? 0, options.lastPaneHeight ?? 0].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !Number.isFinite(options.height)) throw new RangeError('Invalid chart pane dimensions.');
  const { count: sectionCount, gap, ratios, lastPaneHeight = 0 } = options;
  const availableHeight = Math.max(0, Math.floor(options.height));
  const separatorTotal = Math.min(availableHeight, (sectionCount - 1) * gap);
  const sectionAvailableHeight = Math.max(0, availableHeight - separatorTotal);
  const fixedHeight = !options.resized && sectionCount > 1 ? Math.min(lastPaneHeight, Math.max(0, sectionAvailableHeight - (options.mainMinimum ?? 0))) : 0;
  const flexibleCount = sectionCount - (fixedHeight > 0 ? 1 : 0);
  const flexibleHeight = sectionAvailableHeight - fixedHeight;
  const minHeights = minimums(flexibleHeight, flexibleCount, options);
  const normalizedRatios = normalizePaneRatios(ratios, flexibleCount);
  const rawHeights = normalizedRatios.map((ratio) => ratio * flexibleHeight);
  if (fixedHeight > 0) { rawHeights.push(fixedHeight); minHeights.push(fixedHeight); }
  const heights = rawHeights.map((value) => Math.floor(value));
  let remainder = Math.max(0, sectionAvailableHeight - heights.reduce((sum, value) => sum + value, 0));
  if (remainder > 0 && heights.length > 0) {
    const byFraction = rawHeights
      .map((value, index) => ({ index, frac: value - Math.floor(value) }))
      .sort((a, b) => b.frac - a.frac);
    let cursor = 0;
    while (remainder > 0) {
      const target = byFraction[cursor % byFraction.length]!;
      heights[target.index]! += 1;
      remainder -= 1;
      cursor += 1;
    }
  }

  for (let guard = 0; guard < heights.length * 2; guard += 1) {
    const lowIndex = heights.findIndex((height, index) => height < (minHeights[index] ?? 0));
    if (lowIndex < 0) break;
    const needed = (minHeights[lowIndex] ?? 0) - heights[lowIndex]!;
    heights[lowIndex]! += needed;
    let remainingNeeded = needed;
    const donors = heights
      .map((height, index) => ({ index, spare: Math.max(0, height - (minHeights[index] ?? 0)) }))
      .filter((entry) => entry.index !== lowIndex && entry.spare > 0)
      .sort((a, b) => b.spare - a.spare);
    for (const donor of donors) {
      if (remainingNeeded <= 0) break;
      const take = Math.min(donor.spare, remainingNeeded);
      heights[donor.index]! -= take;
      remainingNeeded -= take;
    }
    if (remainingNeeded > 0) break;
  }

  const indicatorTotal = Math.max(0, heights.slice(1).reduce((sum, value) => sum + value, 0));
  const indicatorPaneAreaHeight = Math.max(0, indicatorTotal + separatorTotal);
  const indicatorPaneHeights = heights.slice(1);
  return {
    sectionCount,
    availableHeight,
    sectionAvailableHeight,
    sectionHeights: heights,
    indicatorPaneAreaHeight,
    indicatorPaneHeights,
  };
}

export function resizeChartPanes(options: PaneLayoutOptions, heights: readonly number[], splitterIndex: number, delta: number) {
  const next = heights.slice();
  if (!Number.isFinite(delta)) return next;
  const total = heights.reduce((sum, value) => sum + value, 0);
  const limits = minimums(total, heights.length, options);
  const minTop = limits[splitterIndex] ?? 1;
  const minBottom = limits[splitterIndex + 1] ?? 1;
  const topHeight = next[splitterIndex];
  const bottomHeight = next[splitterIndex + 1];
  if (topHeight == null || bottomHeight == null) return next;
  const minDelta = -(topHeight - minTop);
  const maxDelta = bottomHeight - minBottom;
  const clampedDelta = Math.max(minDelta, Math.min(maxDelta, Math.round(delta)));
  next[splitterIndex] = topHeight + clampedDelta;
  next[splitterIndex + 1] = bottomHeight - clampedDelta;
  return next;
}
