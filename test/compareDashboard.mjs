/** Exercises compare dashboard in a real browser to check the mounted view. */

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { chromium, firefox, webkit } from 'playwright-core';

const [before, after] = process.argv.slice(2);
if (!before || !after) throw new Error('Pass the previous and current profile output directories.');
const roots = { previous: resolve(before, 'site'), current: resolve(after, 'site') };
const reports = [];
for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await engine.launch(name === 'chromium' ?
    (process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) : {});
  try {
    for (const [trial, order] of [['current','previous'],['previous','current']].entries()) {
      for (const version of order) {
        const page = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
        try {
          const errors = [];
          page.on('pageerror', e => errors.push(e.stack || e.message));
          await page.route('http://charts.test/**', async route => {
            const path = new URL(route.request().url()).pathname;
            if (path !== '/' && !/^\/assets\/[\w.-]+\.(?:css|js)$/.test(path)) return route.abort();
            return route.fulfill({contentType: path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript',
              body: await readFile(join(roots[version], path === '/' ? 'index.html' : path.slice(1)))});
          });
          await page.goto('http://charts.test/');
          await page.waitForFunction(() => typeof window.profileDense === 'function');
          await page.evaluate(async () => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            window.disposeCharts();
          });
          const dense = await page.evaluate(current => window.profileDense(undefined, undefined, current), version === 'current');
          assert.deepEqual(errors, []);
          reports.push({engine:name, version, trial:trial+1, dense});
          await writeFile(join(after,'paired.json'), JSON.stringify(reports,null,2));
          console.log(name, trial+1, version);
        } finally { await page.close(); }
      }
    }
  } finally { await browser.close(); }
}
