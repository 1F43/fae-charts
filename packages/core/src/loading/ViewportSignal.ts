/** Publishes visible-range changes so loaders can request data for the current window. */

/** Coalesces navigation/layout notifications outside rendering and React render phases. */
export class ViewportSignal {
  private readonly listeners = new Set<() => void>();
  private queued = false;
  private key: string | undefined;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  notify(value?: unknown): void {
    if (value !== undefined) {
      const nextKey = JSON.stringify(value);
      if (nextKey === this.key) return;
      this.key = nextKey;
    }
    if (this.queued || !this.listeners.size) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      for (const listener of this.listeners) listener();
    });
  }
  clear(): void { this.listeners.clear(); }
}
