/** Provides only locale changed for locale signal. */

import type { LocaleOptions } from './index.js';

/** Per-instance invalidation; listeners are owned and released by tooltip controllers. */
export class LocaleSignal {
  private readonly listeners = new Set<() => void>();
  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  public notify(): void {
    for (const listener of this.listeners) listener();
  }
  public clear(): void {
    this.listeners.clear();
  }
}

export function onlyLocaleChanged<T extends LocaleOptions>(previous: T, next: T): boolean {
  if (previous.locale === next.locale && previous.messages === next.messages) return false;
  const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
  return [...keys].every(
    (key) => key === 'locale' || key === 'messages' || Object.is(previous[key as keyof T], next[key as keyof T]),
  );
}
