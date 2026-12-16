/** Groups hover values and manages the state displayed by chart tooltips. */

import { placeChartTooltip } from './placement.js';
import { resolveLocale } from '../localization/locale.js';
import type { ChartTooltipSource, ChartTooltipOptions, ChartTooltipContext, ChartTooltipContent } from './contracts.js';
import { pixelLength } from '../theme/appearance.js';

interface TooltipGroup {
  host: HTMLElement;
  members: readonly object[];
  active?: object;
}
const groups = new WeakMap<object, TooltipGroup>();
const controllers = new WeakMap<object, ChartTooltipController>();

export function groupChartTooltips(host: HTMLElement, members: readonly object[]) {
  const group: TooltipGroup = { host, members };
  for (const member of members) groups.set(member, group);
  return {
    activate(source: object) {
      if (group.active !== source && group.active) controllers.get(group.active)?.hide();
      group.active = source;
    },
    dispose() {
      for (const member of members) {
        if (groups.get(member) !== group) continue;
        groups.delete(member);
        controllers.get(member)?.hide();
      }
    },
  };
}

interface CachedTooltipRowElements {
  root: HTMLDivElement;
  swatch: HTMLSpanElement;
  name: HTMLSpanElement;
  value: HTMLSpanElement;
}


/**
 * Framework-neutral chart tooltip overlay.
 *
 * It updates a single retained DOM node on animation frames. React/Vue/etc.
 * hosts only create and dispose this controller; pointer movement never
 * requires a framework render.
 */
export class ChartTooltipController {
  private readonly element: HTMLDivElement;
  private readonly unsubscribe: () => void;
  private readonly unsubscribeLocale?: () => void;
  private readonly unsubscribeSuppression?: () => void;
  private frame: number | null = null;
  private pendingContext: ChartTooltipContext | null = null;
  protected options: ChartTooltipOptions;
  private disposed = false;
  private visible = false;
  private titleElement: HTMLDivElement | null = null;
  private readonly rowElements = new Map<string, CachedTooltipRowElements>();
  private customContentActive = false;

  public constructor(
    protected readonly source: ChartTooltipSource,
    private readonly host: HTMLElement,
    options: ChartTooltipOptions = {},
  ) {
    this.options = options;
    this.unsubscribeLocale = source.subscribeLocale?.(() => {
      if (this.pendingContext) this.queueFromPointer(this.pendingContext.pointer.x, this.pendingContext.pointer.y);
    });
    this.element = this.host.ownerDocument.createElement('div');
    this.element.className = this.resolveClassName();
    this.element.setAttribute('role', 'tooltip');
    this.element.setAttribute('aria-hidden', 'true');
    this.element.style.display = 'none';
    host.appendChild(this.element);
    controllers.set(source, this);
    this.unsubscribeSuppression = source.subscribeTooltipSuppression?.(suppressed => {
      if (suppressed) this.hide();
    });
    this.unsubscribe = source.subscribeCrosshair({
      move: (x, y) => this.queueFromPointer(x, y),
      leave: () => this.queue(null),
      data: () => {
        if (this.pendingContext) this.queueFromPointer(this.pendingContext.pointer.x, this.pendingContext.pointer.y);
      },
    });
  }

  public updateOptions(options: ChartTooltipOptions, replace = false): void {
    this.options = replace ? options : { ...this.options, ...options };
    this.element.className = this.resolveClassName();
    if (this.pendingContext) this.queue(this.pendingContext);
  }

  public getElement(): HTMLElement {
    return this.element;
  }

  public hide(): void {
    if (this.frame !== null) this.host.ownerDocument.defaultView!.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.pendingContext = null;
    if (!this.visible) return;
    this.visible = false;
    this.element.style.display = 'none';
    this.element.setAttribute('aria-hidden', 'true');
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingContext = null;
    this.clearStructuredContent();
    this.unsubscribe();
    this.unsubscribeLocale?.();
    this.unsubscribeSuppression?.();
    if (this.frame !== null) this.host.ownerDocument.defaultView!.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.pendingContext = null;
    this.element.remove();
    if (controllers.get(this.source) === this) controllers.delete(this.source);
  }

  private resolveClassName(): string {
    return ['chart-tooltip', 'chart-tooltip__overlay', this.options.className]
      .filter(Boolean)
      .join(' ');
  }

  private queueFromPointer(x: number, y: number): void {
    if (this.disposed) return;
    if (this.source.isTooltipSuppressed?.()) { this.hide(); return; }
    this.queue(this.getContext(x, y));
  }

  protected getContext(x: number, y: number): ChartTooltipContext | null {
    const datum = this.source.getTooltipDatumSnapshot?.() ?? null;
    return datum ? { pointer: { x, y }, anchor: datum.anchor, time: datum.key, datum } : null;
  }

  private queue(context: ChartTooltipContext | null): void {
    if (this.disposed) return;
    if (this.source.isTooltipSuppressed?.()) { this.hide(); return; }
    this.pendingContext = context;
    if (this.frame !== null) return;
    this.frame = this.host.ownerDocument.defaultView!.requestAnimationFrame(() => {
      this.frame = null;
      if (this.disposed) return;
      const pending = this.pendingContext;
      if (!pending || this.source.isTooltipSuppressed?.()) {
        this.hide();
        return;
      }
      this.render(pending);
    });
  }

  private render(context: ChartTooltipContext): void {
    const group = groups.get(this.source);
    if (group && group.active !== this.source) { this.hide(); return; }
    const container = group?.host ?? this.host;
    if (this.element.parentElement !== container) container.appendChild(this.element);
    if (this.options.renderContent) {
      this.clearStructuredContent();
      this.element.replaceChildren();
      this.customContentActive = true;
      this.options.renderContent(this.element, context);
    } else {
      if (this.customContentActive) {
        this.element.replaceChildren();
        this.customContentActive = false;
      }
      const content = this.options.content?.(context) ?? this.createDefaultContent(context);
      if (!content || content.rows.length === 0) {
        this.hide();
        return;
      }
      if (group) {
        const rows: ChartTooltipContent['rows'][number][] = [];
        group.members.forEach((member, index) => {
          const peer = controllers.get(member);
          if (!peer || peer.options.renderContent || peer.source.isTooltipSuppressed?.()) return;
          const snapshot = peer.source.getTooltipDatumSnapshot?.();
          if (!snapshot || snapshot.key !== context.time) return;
          const next = { pointer: snapshot.anchor, anchor: snapshot.anchor, time: snapshot.key, datum: snapshot };
          const data = peer === this ? content : peer.options.content?.(next) ?? peer.createDefaultContent(next);
          for (const row of data?.rows ?? []) rows.push({ ...row, id: index + '/' + row.id });
        });
        this.renderStructuredContent({ title: content.title, rows });
      } else this.renderStructuredContent(content);
    }
    if (!this.visible) {
      this.element.style.display = 'grid';
      this.visible = true;
      this.element.setAttribute('aria-hidden', 'false');
    }
    this.position(context);
  }

  protected createDefaultContent(context: ChartTooltipContext): ChartTooltipContent | null {
    const locale = this.options.locale ?? this.source.getLocale?.();
    const sourceMessages = resolveLocale(locale).language === resolveLocale(this.source.getLocale?.()).language
      ? this.source.getLocaleMessages?.() : undefined;
    const options = { ...this.source.getTooltipFormatters?.(), ...this.options, locale, messages: { ...sourceMessages, ...this.options.messages } };
    return this.source.getDefaultTooltipContent?.(context, options) ?? null;
  }

  private renderStructuredContent(content: ChartTooltipContent): void {
    if (content.title) {
      this.titleElement ??= this.host.ownerDocument.createElement('div');
      this.titleElement.className = 'chart-tooltip__title';
      if (this.titleElement.textContent !== content.title) this.titleElement.textContent = content.title;
      if (!this.titleElement.parentNode) this.element.prepend(this.titleElement);
    } else if (this.titleElement) {
      this.titleElement.remove();
      this.titleElement = null;
    }
    let next = this.titleElement ? this.titleElement.nextElementSibling : this.element.firstElementChild;
    const retainedIds = new Set<string>();
    for (const row of content.rows) {
      retainedIds.add(row.id);
      let elements = this.rowElements.get(row.id);
      if (!elements) {
        const root = this.host.ownerDocument.createElement('div');
        root.className = 'chart-tooltip__row';
        const swatch = this.host.ownerDocument.createElement('span');
        swatch.className = 'chart-tooltip__swatch';
        swatch.setAttribute('aria-hidden', 'true');
        const name = this.host.ownerDocument.createElement('span');
        name.className = 'chart-tooltip__name';
        const value = this.host.ownerDocument.createElement('span');
        value.className = 'chart-tooltip__value';
        root.append(swatch, name, value);
        elements = { root, swatch, name, value };
        this.rowElements.set(row.id, elements);
      }
      elements.root.toggleAttribute('data-detail', !!row.detail);
      if (row.color) {
        elements.swatch.style.display = '';
        elements.swatch.style.background = row.color;
      } else {
        elements.swatch.style.display = 'none';
      }
      if (elements.name.textContent !== row.name) elements.name.textContent = row.name;
      if (elements.value.textContent !== row.value) elements.value.textContent = row.value;
      if (elements.root !== next) this.element.insertBefore(elements.root, next);
      next = elements.root.nextElementSibling;
    }
    for (const [id, elements] of this.rowElements) {
      if (retainedIds.has(id)) continue;
      elements.root.remove();
      this.rowElements.delete(id);
    }
  }

  private clearStructuredContent(): void {
    this.titleElement = null;
    this.rowElements.clear();
  }

  private position(context: ChartTooltipContext): void {
    let { pointer, anchor } = context;
    const css = this.host.ownerDocument.defaultView?.getComputedStyle(this.element);
    const offset = Math.max(0, this.options.offset ?? pixelLength(this.element,
      css?.getPropertyValue('--chart-tooltip-offset').trim() ?? '', (parseFloat(css?.fontSize ?? '') || 16) * 0.75));
    const width = this.element.offsetWidth;
    const height = this.element.offsetHeight;
    const group = groups.get(this.source);
    const container = group?.host ?? this.host;
    const hostWidth = container.clientWidth, hostHeight = container.clientHeight;
    let bounds = this.source.getTooltipBounds?.();
    if (group) {
      const origin = this.host.getBoundingClientRect(), outer = container.getBoundingClientRect();
      const dx = (origin.left - outer.left) * hostWidth / (outer.width || 1);
      const dy = (origin.top - outer.top) * hostHeight / (outer.height || 1);
      pointer = { x: pointer.x + dx, y: pointer.y + dy };
      anchor = { x: anchor.x + dx, y: anchor.y + dy };
      const first = controllers.get(group.members[0]!)?.source.getTooltipBounds?.();
      const last = controllers.get(group.members[group.members.length - 1]!);
      const bottom = last?.source.getTooltipBounds?.()?.bottom;
      if (bounds) bounds = { ...bounds, top: first?.top ?? 0, bottom: hostHeight - (last && bottom ? last.host.clientHeight - bottom : 0) };
    }
    const plot = bounds;
    const gap = Math.max(0, Math.min(offset, (hostWidth - width) / 2, (hostHeight - height) / 2));
    const fitsX = plot && plot.right - plot.left >= width + 2 * gap;
    const fitsY = plot && plot.bottom - plot.top >= height + 2 * gap;
    const custom = this.options.position?.(context, width, height);
    const [x, y] = custom && custom.length === 2 && custom.every(Number.isFinite) ? [custom[0]!, custom[1]!] : placeChartTooltip(anchor.x, anchor.y, width, height, {
      left: fitsX ? plot.left + gap : gap, right: fitsX ? plot.right - gap : hostWidth - gap,
      top: fitsY ? plot.top + gap : gap, bottom: fitsY ? plot.bottom - gap : hostHeight - gap,
    }, offset, pointer.x, pointer.y);
    this.element.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  }
}
