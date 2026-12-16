/** Checks that series bindings keeps the previous subscription when a replacement fails its first read. */

import { expect, it, vi } from 'vitest';
import { SeriesBindings } from '../src/data/SeriesBindings.js';

function source() {
  let notify = () => {};
  const unsubscribe = vi.fn();
  return { unsubscribe, notify: () => notify(), subscribe(listener: () => void) {
    notify = listener;
    listener();
    return unsubscribe;
  } };
}

it('keeps the previous subscription when a replacement fails its first read', () => {
  const bindings = new SeriesBindings();
  const original = source(), replacement = source(), read = vi.fn();
  const detach = bindings.bind('volume', original, read);
  expect(read).toHaveBeenCalledOnce();
  expect(() => bindings.bind('volume', replacement, () => { throw new Error('No snapshot'); })).toThrow('No snapshot');
  replacement.notify();
  original.notify();
  expect(read).toHaveBeenCalledTimes(2);
  expect(replacement.unsubscribe).toHaveBeenCalledOnce();
  detach();
  detach();
  original.notify();
  expect(read).toHaveBeenCalledTimes(2);
  expect(original.unsubscribe).toHaveBeenCalledOnce();
});

it('allows an initial invalidation callback to replace or dispose the source', () => {
  const bindings = new SeriesBindings();
  const first = source(), second = source(), read = vi.fn();
  const stale = bindings.bind('price', first, vi.fn(), () => bindings.bind('price', second, read));
  stale();
  second.notify();
  expect(read).toHaveBeenCalledTimes(2);
  bindings.clear();
  second.notify();
  expect(read).toHaveBeenCalledTimes(2);
  expect(second.unsubscribe).toHaveBeenCalledOnce();
});
