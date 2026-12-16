/** Synchronizes visible ranges and interaction state between linked chart views. */

import { groupChartTooltips } from '../tooltip/ChartTooltipController.js';
import type { NumericDomain, NumericScaleType } from '../scales/NumericScale.js';

export interface LinkedChartView {
  model: {
    getInteractionLayout(): { x: NumericDomain; xType: NumericScaleType } | null;
    setInteractionDomains(domains: { x: NumericDomain }): void;
    subscribeViewport(listener: () => void): () => void;
    subscribeCrosshair(listener: { move(): void; leave(): void }): () => void;
    getTooltipDatumSnapshot(): { key: number } | null;
    setDataCursorAt(value: number): boolean;
    clearPointer(): boolean;
  };
  invalidate(): void;
  invalidateInteraction(): void;
}

export function linkChartViews(
  charts: readonly LinkedChartView[], options: { viewport?: boolean; cursor?: boolean; tooltipHost?: HTMLElement } = {},
): () => void {
  const members = [...new Set(charts)];
  const releases: (() => void)[] = [];
  const tooltips = options.tooltipHost && options.cursor !== false
    ? groupChartTooltips(options.tooltipHost, members.map(chart => chart.model)) : undefined;
  if (tooltips) releases.push(tooltips.dispose);
  let updating = false;
  function updatePeers(source: LinkedChartView, update: (peer: LinkedChartView) => void) {
    if (updating) return;
    updating = true;
    try { for (const peer of members) if (peer !== source) update(peer); }
    finally { updating = false; }
  }
  const syncViewport = (source: LinkedChartView) => {
    const layout = source.model.getInteractionLayout();
    if (!layout) return;
    updatePeers(source, peer => {
      const current = peer.model.getInteractionLayout();
      if (!current || current.xType !== layout.xType ||
        (current.x.min === layout.x.min && current.x.max === layout.x.max)) return;
      peer.model.setInteractionDomains({ x: { ...layout.x } });
      peer.invalidate();
    });
  };
  for (const source of members) {
    if (options.viewport !== false) releases.push(source.model.subscribeViewport(() => syncViewport(source)));
    if (options.cursor !== false) releases.push(source.model.subscribeCrosshair({
      move() {
        if (!updating) tooltips?.activate(source.model);
        const value = source.model.getTooltipDatumSnapshot()?.key;
        if (value !== undefined) updatePeers(source, peer => {
          if (peer.model.setDataCursorAt(value)) peer.invalidateInteraction();
        });
      },
      leave() { updatePeers(source, peer => { if (peer.model.clearPointer()) peer.invalidateInteraction(); }); },
    }));
  }
  if (options.viewport !== false && members[0]) syncViewport(members[0]);
  return () => { for (const release of releases.splice(0)) release(); };
}
