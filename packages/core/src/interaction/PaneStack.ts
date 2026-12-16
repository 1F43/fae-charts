/** Provides chart panes, count, and layout for pane stack. */

import { layoutChartPanes, normalizePaneRatios, resizeChartPanes, type PaneLayoutOptions } from './ChartPanes.js';

export interface ChartPaneStackOptions extends Omit<PaneLayoutOptions, 'height' | 'count' | 'resized'> {
  bottomInset?: () => number;
  splitter?: (host: HTMLElement, control: {
    index: number; getContainerSize(): number; onPixelDelta(delta: number): void;
  }) => { dispose(): void };
  onLayout(layout: ReturnType<typeof layoutChartPanes>): void;
}

export function mountChartPanes(host: HTMLElement, options: ChartPaneStackOptions) {
  const count = options.ratios.length;
  let config = { ...options, count, height: 0, resized: false };
  let layout = layoutChartPanes(config);
  let disposed = false;
  const resize = (index: number, delta: number) => {
    if (disposed || !layout.sectionAvailableHeight) return;
    const next = resizeChartPanes(config, layout.sectionHeights, index, delta);
    if (next[index] === layout.sectionHeights[index]) return;
    config = { ...config, ratios: normalizePaneRatios(next, count), resized: true };
    update();
  };
  const handles: { slot: HTMLDivElement; control?: { dispose(): void } }[] = [];
  let observer: ResizeObserver | undefined;
  function update() {
    if (disposed) return;
    config.height = Math.max(0, host.clientHeight - (options.bottomInset?.() ?? 0));
    layout = layoutChartPanes(config);
    let top = 0;
    handles.forEach(({ slot }, index) => {
      top += layout.sectionHeights[index]!;
      slot.style.top = (top + config.gap / 2) + 'px';
      if (options.splitter && handles.length > 1) {
        // Split overlapping drag targets halfway between neighboring dividers.
        const inset = (height: number) => 'calc(50% - ' + (height + config.gap) / 2 + 'px)';
        const above = index ? inset(layout.sectionHeights[index]!) : '0px';
        const below = index + 1 < handles.length ? inset(layout.sectionHeights[index + 1]!) : '0px';
        slot.style.clipPath = 'inset(' + above + ' 0 ' + below + ' 0)';
      }
      top += config.gap;
    });
    options.onLayout(layout);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    for (const { slot, control } of handles) { control?.dispose(); slot.remove(); }
  }
  try {
    for (let index = 0; index < count - 1; index++) {
      const slot = host.ownerDocument.createElement('div');
      slot.className = 'chart-pane-divider';
      slot.style.setProperty('--_chart-pane-gap', options.gap + 'px');
      host.append(slot);
      const handle: typeof handles[number] = { slot };
      handles.push(handle);
      handle.control = options.splitter?.(slot, {
        index, getContainerSize: () => layout.sectionAvailableHeight,
        onPixelDelta: delta => resize(index, delta),
      });
    }
    observer = new host.ownerDocument.defaultView!.ResizeObserver(update);
    observer.observe(host);
    update();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    resize, update,
    reset() { config = { ...config, ratios: options.ratios, resized: false }; update(); },
    dispose,
  };
}
