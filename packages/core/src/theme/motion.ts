/** Provides scale, speed, and media for motion. */

const preferences = new WeakMap<Window, { matchMedia: Window['matchMedia']; media: MediaQueryList }>();

export function motionPreference(view: Window | null) {
  if (!view?.matchMedia) return;
  const cached = preferences.get(view);
  if (cached?.matchMedia === view.matchMedia) return cached.media;
  const media = view.matchMedia('(prefers-reduced-motion: reduce)');
  preferences.set(view, { matchMedia: view.matchMedia, media });
  return media;
}

export function motionDisabled(element?: HTMLElement, preference?: MediaQueryList) {
  return preference?.matches || element?.closest?.('[animation-enabled]')?.getAttribute('animation-enabled') === 'false';
}

export function chartMotionScale(view: Window | null, css?: CSSStyleDeclaration, element?: HTMLElement) {
  if (motionDisabled(element, motionPreference(view))) return 0;
  const get = (key: string) => css?.getPropertyValue(key).trim();
  if (get('--animation-enabled') === '0') return 0;
  const scale = parseFloat(get('--motion-scale') ?? '');
  if (Number.isFinite(scale)) return Math.max(0, scale);
  const speed = parseFloat(get('--animation-speed') ?? '');
  return Number.isFinite(speed) && speed > 0 ? 1 / speed : 1;
}

export function observeChartMotion(host: HTMLElement, refresh: () => void) {
  const view = host.ownerDocument.defaultView!;
  const media = motionPreference(view);
  const change = () => refresh();
  const observer = new view.MutationObserver(refresh);
  for (let node: HTMLElement | null = host; node; node = node.parentElement)
    observer.observe(node, { attributes: true, attributeFilter: ['animation-enabled'] });
  media?.addEventListener?.('change', change);
  return () => {
    observer.disconnect();
    media?.removeEventListener?.('change', change);
  };
}
