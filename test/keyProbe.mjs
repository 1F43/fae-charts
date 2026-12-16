/** Measures key probe with repeatable workloads to compare performance. */

import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';

export async function keyProbe(page) {
  let running = false, task = Promise.resolve(), acknowledge;
  let samples = [];
  await page.exposeFunction('ackKey', () => acknowledge?.());
  await page.evaluate(() => {
    document.addEventListener('keydown', e => { if (e.key === 'F8') { e.preventDefault(); window.ackKey(); } }, true);
  });
  async function inject() {
    for (let n = 0; running; n++) {
      await delay(7 + (n * 7) % 19);
      if (!running) break;
      let timer;
      const start = performance.now();
      const key = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Error('Key acknowledgement timed out')), 2000);
        acknowledge = () => { samples.push(performance.now() - start); resolve(); };
      });
      try { await Promise.all([key, page.keyboard.press('F8')]); }
      finally { clearTimeout(timer); acknowledge = undefined; }
    }
  }
  await page.exposeFunction('observeInput', enabled => {
    running = enabled;
    if (enabled) { samples = []; task = inject(); }
  });
  return async () => {
    running = false;
    await task;
    const sorted = samples.slice().sort((a,b) => a-b);
    if (sorted.length < 3) throw Error('Too few key events');
    const percentile = p => sorted[Math.ceil(sorted.length*p)-1];
    return { keys: samples.length, keyMedianMs: percentile(0.5), keyP95Ms: percentile(0.95),
      keyMaxMs: sorted.at(-1), keySamplesMs: samples };
  };
}
