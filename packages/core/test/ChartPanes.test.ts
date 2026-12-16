/** Checks that chart panes centers the time badge in a tight axis before falling back inside the pane. */

import { drawAxisBadge } from '../src/rendering/axisBadge.js';
import type { RenderContext } from '../src/rendering/RenderContext.js';
import { getPaneArea } from '../src/interaction/PaneLayout.js';
import { drawPaneFrame, drawPaneTicks } from '../src/rendering/PaneAxes.js';
import { describe, expect, it, vi } from 'vitest';
import { layoutChartPanes, resizeChartPanes } from '../src/interaction/ChartPanes.js';

const config = { height: 600, ratios: [300, 180, 115], count: 3, gap: 4, mainMinimum: 180, paneMinimum: 80 };
describe('chart pane layout', () => {
  it('centers the time badge in a tight axis before falling back inside the pane', () => {
    const ctx = { getFont: () => '', measureText: () => 60, drawText: vi.fn(), drawRoundedRect: vi.fn() } as unknown as RenderContext;
    const plot = { left: 50, top: 25, right: 400, bottom: 300, width: 400, height: 325 };
    for (const side of ['top', 'bottom'] as const) {
      const badge = drawAxisBadge(ctx, plot, side, 150, '12:30', 14, 4, 'surface', 'text', [], { fallbackInside: true })!;
      expect(badge.y + badge.height / 2).toBe(side === 'top' ? 12.5 : 312.5);
    }
  });

  it('reserves space for dividers and preserves the committed heights', () => {
    const layout = layoutChartPanes(config);
    expect(layout.sectionHeights).toEqual([299, 179, 114]);
    const ratios = resizeChartPanes(config, layout.sectionHeights, 1, 70);
    expect(ratios).toEqual([299, 213, 80]);
    expect(layoutChartPanes({ ...config, ratios }).sectionHeights).toEqual(ratios);
  });

  it('allows any pane to collapse and reopen when no minimum is configured', () => {
    const options = { height: 308, gap: 4, count: 3, ratios: [1, 1, 1] };
    const initial = layoutChartPanes(options).sectionHeights;
    for (const [index, delta, collapsed] of [[0, -200, 0], [0, 200, 1], [1, 200, 2]] as const) {
      const ratios = resizeChartPanes(options, initial, index, delta);
      const next = layoutChartPanes({ ...options, ratios }).sectionHeights;
      expect(next[collapsed]).toBe(0);
      expect(resizeChartPanes(options, next, index, -delta / 2)).toEqual(initial);
    }
  });

  it('keeps pane frames aligned through a collapse and honors grid and label visibility', () => {
    const request = { mainPaneBottom: 100, paneAreaBottom: 180, left: 54, right: 300, heights: [0, 72], gap: 4 };
    expect(getPaneArea({ ...request, paneIndex: 0 })).toBeNull();
    const area = getPaneArea({ ...request, paneIndex: 1 })!;
    expect(area.top).toBe(108);
    const ctx = { drawLine: vi.fn(), drawRect: vi.fn(), drawText: vi.fn() };
    drawPaneFrame(ctx, area, 300, { vertical: { position: 'left', snap: false, gap: 4, borderColor: 'edge' } });
    expect(ctx.drawLine).toHaveBeenCalledWith(54, 108, 54, 180, expect.objectContaining({ color: 'edge' }));
    expect(ctx.drawRect).toHaveBeenCalledWith(0, 104, 300, 4, expect.anything());
    const ticks = { fontSize: 12, format: String, grid: false, labels: false };
    drawPaneTicks(ctx, area, 300, { min: 0, max: 10 }, ticks);
    expect(ctx.drawLine).toHaveBeenCalledTimes(1);
    expect(ctx.drawText).not.toHaveBeenCalled();
  });

  it('fits short previews without losing pixels', () => {
    for (const height of [0, 8, 9, 60, 156, 330]) {
      const layout = layoutChartPanes({ ...config, height });
      expect(layout.sectionHeights[0]! + layout.indicatorPaneAreaHeight).toBe(height);
      expect(layout.sectionHeights.every(value => value >= 0)).toBe(true);
    }
  });
  it('preserves a compact statistics pane until explicitly resized', () => {
    const fixed = { ...config, lastPaneHeight: 24 };
    const initial = layoutChartPanes(fixed).sectionHeights;
    expect(initial[2]).toBe(24);
    expect(resizeChartPanes(fixed, initial, 1, -30)[2]).toBe(54);
  });
});
