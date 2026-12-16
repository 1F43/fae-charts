/** Moves through chart data with the keyboard and provides values for accessible reading. */

import { chartReaderText } from '../localization/ChartReaderText.js';
import type { LocaleOptions } from '../localization/locale.js';

export type ChartCursorDirection = 'previous' | 'next' | 'first' | 'last';
const directions = new Map<string, ChartCursorDirection>([
  ['ArrowLeft', 'previous'], ['ArrowRight', 'next'], ['Home', 'first'], ['End', 'last'],
]);
let nextDescription = 0;

export function attachChartReader(element: HTMLElement, host: HTMLElement, cursor?: {
  move(direction: ChartCursorDirection): string | null;
  clear(): void;
}) {
  const doc = host.ownerDocument;
  const description = doc.createElement('span');
  do { description.id = 'chart-description-' + ++nextDescription; } while (doc.getElementById(description.id));
  description.hidden = true;
  const status = doc.createElement('span');
  status.style.cssText = 'position:absolute;width:var(--visually-hidden-size, 1em);height:var(--visually-hidden-size, 1em);overflow:hidden;clip-path:inset(50%)';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  host.append(description);
  element.setAttribute('aria-describedby', description.id);
  if (cursor) {
    host.append(status);
    element.tabIndex = 0;
    element.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End Escape');
    element.addEventListener('keydown', keydown);
    element.addEventListener('blur', clear);
  }

  function clear() {
    cursor?.clear();
    status.textContent = '';
  }

  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.target !== element || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') { clear(); return; }
    const direction = directions.get(event.key);
    if (!direction || !cursor) return;
    event.preventDefault();
    const value = cursor.move(direction);
    if (value !== null) status.textContent = value;
  }

  return {
    update(options: LocaleOptions, label: string, summary = '') {
      element.setAttribute('aria-label', label);
      const help = cursor ? chartReaderText(options)('Use Left and Right to read values, Home and End to jump, and Escape to clear.') : '';
      description.textContent = [summary, help].filter(Boolean).join(' ');
    },
    clear,
    dispose() {
      element.removeEventListener('keydown', keydown);
      element.removeEventListener('blur', clear);
      element.removeAttribute('aria-keyshortcuts');
      element.removeAttribute('aria-describedby');
      description.remove();
      status.remove();
    },
  };
}
