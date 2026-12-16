/** Defines ID, source, and read for series bindings. */

export class SeriesBindings {
  private readonly subscriptions = new Map<string, () => void>();

  bind(
    id: string,
    source: { subscribe(listener: () => void): () => void },
    read: () => void,
    invalidate?: () => void,
  ): () => void {
    let active = false;
    const unsubscribe = source.subscribe(() => {
      if (!active || this.subscriptions.get(id) !== detach) return;
      read();
      invalidate?.();
    });
    let detached = false;
    const detach = () => {
      if (detached) return;
      detached = true;
      active = false;
      if (this.subscriptions.get(id) === detach) this.subscriptions.delete(id);
      unsubscribe();
    };
    const previous = this.subscriptions.get(id);
    this.subscriptions.set(id, detach);
    try {
      read();
    } catch (error) {
      if (!detached && previous) this.subscriptions.set(id, previous);
      else if (detached) previous?.();
      detach();
      throw error;
    }
    previous?.();
    active = !detached;
    if (active) {
      try {
        invalidate?.();
      } catch (error) {
        detach();
        throw error;
      }
    }
    return detach;
  }

  clear(): void {
    for (const detach of this.subscriptions.values()) detach();
  }
}
