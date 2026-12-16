/** Manages click actions for legend. */

export interface LegendEntry {
  id: string;
  label: string;
  color: string;
  visible: boolean;
  disabled?: boolean;
}

export function mountSeriesLegend(host: HTMLElement, toggle: (id: string) => void, highlight?: (id: string, active: boolean) => void,
  attachScroll?: (frame: HTMLElement, viewport: HTMLElement) => () => void) {
  const doc = host.ownerDocument;
  const frame = doc.createElement('div');
  frame.className = 'chart-series-legend-frame';
  const viewport = doc.createElement('div');
  viewport.className = 'chart-series-legend';
  viewport.setAttribute('role', 'group');
  frame.append(viewport);
  host.append(frame);
  const stopScroll = attachScroll?.(frame, viewport);
  const buttons = new Map<string, HTMLButtonElement>();

  return {
    update(entries: readonly LegendEntry[], label: string, position: 'top' | 'bottom' = 'top') {
      frame.hidden = !entries.length;
      frame.dataset.position = position;
      viewport.setAttribute('aria-label', label);
      const ids = new Set(entries.map(entry => entry.id));
      for (const [id, button] of buttons) if (!ids.has(id)) {
        button.remove();
        buttons.delete(id);
      }
      let previous: HTMLButtonElement | null = null;
      for (const entry of entries) {
        const { id } = entry;
        let button = buttons.get(id);
        if (!button) {
          button = doc.createElement('button');
          button.type = 'button';
          button.addEventListener('click', () => toggle(id));
          if (highlight) {
            button.addEventListener('pointerenter', () => highlight(id, true));
            button.addEventListener('pointerleave', () => highlight(id, false));
            button.addEventListener('focus', () => highlight(id, true));
            button.addEventListener('blur', () => highlight(id, false));
          }
          buttons.set(id, button);
        }
        if (button.textContent !== entry.label) button.textContent = entry.label;
        button.style.setProperty('--series-color', entry.color);
        button.setAttribute('aria-pressed', String(entry.visible));
        button.disabled = !!entry.disabled;
        const current: Element | null = previous ? previous.nextElementSibling : viewport.firstElementChild;
        if (current !== button) viewport.insertBefore(button, current);
        previous = button;
      }
    },
    dispose() { stopScroll?.(); frame.remove(); buttons.clear(); },
  };
}

type LegendSeries = { id: string; name: string; visible?: boolean; visibilityGroup?: string; showInLegend?: boolean };

export function scrollingLegend(attach: (frame: HTMLElement, viewport: HTMLElement,
  options: { axis: 'x'; observeContent: true }) => () => void) {
  return (host: HTMLElement, toggle: (id: string) => void, highlight?: (id: string, active: boolean) => void) =>
    mountSeriesLegend(host, toggle, highlight, (frame, viewport) =>
      attach(frame, viewport, { axis: 'x', observeContent: true }));
}

export function bindSeriesLegend(mount = mountSeriesLegend) {
  const hidden = new Set<string>();
  let legend: ReturnType<typeof mountSeriesLegend> | undefined;
  let refresh: () => void;
  const visible = (item: LegendSeries) => item.visible !== false && !hidden.has(item.id)
    && !(item.visibilityGroup && hidden.has(item.visibilityGroup));
  const dispose = () => { legend?.dispose(); legend = undefined; hidden.clear(); };
  return {
    visible, dispose,
    update<T extends LegendSeries>(host: HTMLElement, enabled: boolean | undefined, series: readonly T[],
      label: string, color: (item: T, index: number) => string, apply: (hidden: ReadonlySet<string>) => void) {
      if (!enabled) { dispose(); return; }
      const ids = new Set(series.map(item => item.id));
      for (const id of hidden) if (!ids.has(id)) hidden.delete(id);
      legend ??= mount(host, id => {
        if (hidden.has(id)) hidden.delete(id);
        else hidden.add(id);
        refresh();
      });
      const sync = () => legend!.update(series.flatMap((item, index) => item.showInLegend === false ? [] : [{
        id: item.id, label: item.name, color: color(item, index), visible: visible(item), disabled: item.visible === false,
      }]), label);
      refresh = () => { apply(hidden); sync(); };
      if (hidden.size) refresh();
      else sync();
    },
  };
}
