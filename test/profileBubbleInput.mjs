/** Exercises profile bubble input in a real browser to check the mounted view. */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { keyProbe } from './keyProbe.mjs';
import { chromium, firefox, webkit } from 'playwright-core';

const [oldDir, newDir] = process.argv.slice(2);
if (!oldDir || !newDir) throw new Error('Supply the previous and current gallery directories.');
const cases = ['10,000 individual bubbles', '10,000 equal-size batched bubbles'];
const report = [];
for (const [engineName, engine] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await engine.launch(engine === chromium ? { executablePath: process.env.CHROME_PATH, channel: process.env.CHROME_PATH ? undefined : 'chrome' } : {});
  try {
    for (const [trial, order] of [[oldDir, newDir], [newDir, oldDir]].entries()) {
      for (const dir of order) {
        const page = await browser.newPage({viewport:{width:1500,height:1100}});
        try {
          await page.route('http://charts.test/**', async route => {
            const path = new URL(route.request().url()).pathname;
            if (path !== '/' && !/^\/assets\/[\w.-]+\.(js|css)$/.test(path)) return route.abort();
            return route.fulfill({contentType:path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript',
              body: await readFile(join(dir, 'site', path === '/' ? 'index.html' : path.slice(1)))});
          });
          await page.goto('http://charts.test/');
          await page.waitForFunction(() => typeof window.profileDense === 'function');
          await page.evaluate(() => window.disposeCharts());
          const readInput = await keyProbe(page);
          for (const name of dir === newDir ? [...cases, '10,000 interactive circles'] : cases) {
            const redraws = [], samples = [];
            while (samples.length < 30) {
              const [timing] = await page.evaluate(name => window.profileDense(name, window.observeInput), name);
              redraws.push(timing);
              samples.push(...(await readInput()).keySamplesMs);
            }
            const sorted = samples.slice().sort((a,b) => a-b);
            report.push({engine:engineName,trial:trial+1,build:dir === oldDir ? 'previous' : 'current', name,
              redraws, keys:samples.length, keyMedianMs: sorted[Math.ceil(.5*samples.length)-1],
              keyP95Ms: sorted[Math.ceil(.95*samples.length)-1], keyMaxMs: sorted.at(-1), keySamplesMs:samples});
          }
          await writeFile(join(newDir,'input.json'),JSON.stringify(report,null,2));
          console.log(engineName,trial+1,dir === oldDir ? 'previous' : 'current');
        } finally { await page.close(); }
      }
    }
  } finally { await browser.close(); }
}
