/** Exercises profile dashboard in a real browser using click and keyboard interactions. */

import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { chromium, firefox, webkit } from 'playwright-core';

const output = resolve(process.env.CHART_RESULTS ?? '.tmp/dashboard-profile');
const site = join(output, 'site');
await mkdir(output, { recursive: true });
const previous = process.env.CHART_DASHBOARD_BUILD;
const alias = previous ? [
  {find:'@fae-suite/charts-cartesian/dashboard/options', replacement: resolve(previous,'cartesian/dashboard/options.js')},
  {find:'@fae-suite/charts-cartesian/dashboard', replacement: resolve(previous,'cartesian/dashboard/index.js')},
  {find:/^@fae-suite\/charts-core$/, replacement: resolve(previous,'core/index.js')},
] : [];
const built = await build({ configFile: false, resolve:{alias}, root: resolve('test/dashboard'), base: './',
  logLevel: 'error', build: { outDir: site, emptyOutDir: true } });
if (process.argv.includes('--build-only')) process.exit(0);
const chunks = built.output.filter(file => file.type === 'chunk');
const bundle = chunks.map(file => ({ file: file.fileName, bytes: Buffer.byteLength(file.code), gzipBytes: gzipSync(file.code).length }));
const report = { bundle, browsers: [] };

async function captureDetail(page, engine, file) {
  if (engine !== 'webkit') return page.locator('.detail').screenshot({path:file});
  await page.locator('.detail').evaluate(card => {
    card.style.cssText = 'position:fixed;top:0;left:0;margin:0;width:940px';
  });
  await page.setViewportSize({width:1184,height:747});
  await page.screenshot({path:file});
}

for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
  const browser = await engine.launch(name === 'chromium' ?
    (process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.route('http://charts.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path !== '/' && !/^\/assets\/[\w.-]+\.(?:js|css)$/.test(path)) return route.abort();
      await route.fulfill({ contentType: path === '/' ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript',
        body: await readFile(join(site, path === '/' ? 'index.html' : path.slice(1))) });
    });
    await page.goto('http://charts.test/');
    await page.waitForFunction(() => typeof window.verifyCharts === 'function', undefined, { timeout: 15000 }).catch(error => { throw Error(errors.join('\n') || error.message); });
    if (process.argv.includes('--appearance')) {
      for (const scheme of ['light','dark']) {
        await page.emulateMedia({colorScheme:scheme});
        await page.reload();
        await page.waitForFunction(() => typeof window.checkShapeTheme === 'function');
        const theme = await page.evaluate(() => window.checkShapeTheme());
        assert.deepEqual(theme,{before:3,frame:'8px',tip:8,square:0,tooltip:12,surface:'3px',restored:3});
        assert.equal((await page.evaluate(() => window.verifyCharts())).filter(chart=>chart.png && chart.colorPixels>100).length,16);
        if (name === 'chromium') {
          await page.setViewportSize({width:1040,height:680});
          await page.locator('article').evaluateAll(cards => {
            for (const card of cards) card.hidden = !['Grouped bars','Floating bars','Doughnut','Waterfall'].includes(card.querySelector('h2').textContent);
          });
          await page.evaluate(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          await page.locator('main').screenshot({path:join(output,scheme+'.png')});
        }
      }
      assert.deepEqual(errors,[]);
      console.log(name, 'light and dark charts, scoped radii and theme refresh passed');
      continue;
    }
    if (process.argv.includes('--check-bubbles')) {
      await page.evaluate(() => { window.disposeCharts(); document.querySelector('main').remove(); });
      const footprints = await page.evaluate(() => window.measureSmallBubbles());
      for (const [index, diameter] of [0,12,24].entries()) {
        const {width,height,ink} = footprints[index];
        assert.ok(Math.abs(width-diameter) <= 1 && Math.abs(height-diameter) <= 1, JSON.stringify(footprints));
        assert.ok(Math.abs(ink-Math.PI*(diameter/2)**2) <= Math.max(0.5,diameter), JSON.stringify(footprints));
      }
      const point = await page.evaluate(async () => {
        window.probe = await window.pickCircle();
        return {x: window.probe.x, y: window.probe.y};
      });
      await page.mouse.click(point.x,point.y);
      await page.locator('[aria-label="Observations"][tabindex]').focus();
      await page.keyboard.press('End');
      assert.match(await page.getByRole('status').textContent(), /Selected observation.*X 113.*Y 113.*Size 25/);
      if (name === 'chromium') {
        await page.locator('[aria-label="Observations"][tabindex]').screenshot({path: join(output,'bubble-selection.png')});
      }
      const [selected] = await page.evaluate(() => window.probe.selected);
      assert.deepEqual(selected, {name:'Selected observation', dataIndex:9999, value:[113,113,25]});
      await page.evaluate(() => {
        window.probe.dispose();
        return new Promise(resolve => window.showBubbleDetail({renderer:'circles'}, resolve));
      });
      await page.waitForFunction(() => document.querySelector('.detail canvas'));
      await captureDetail(page, name, join(output, name + '-individual.png'));
      assert.deepEqual(errors, []);
      console.log(name, 'selected named circle during browser click');
      continue;
    }
    const rendered = await page.evaluate(() => window.verifyCharts());
    assert.equal(rendered.length, 16);
    for (const chart of rendered) assert.ok(chart.png && chart.colorPixels > 100, JSON.stringify(chart));
    const controls = await page.evaluate(() => window.verifyControls());
    assert.match(controls.spoken, /Rates.*Mon.*18/);
    for (const [key, value] of Object.entries(controls)) if (key !== 'spoken') assert.equal(value, true, key);
    await page.screenshot({ path: join(output, name + '-gallery.png'), fullPage: true });
    const pixels = await page.evaluate(() => window.verifyBatchedGeometry());
    for (const probe of pixels) assert.equal(probe.color, probe.expected, JSON.stringify(probe));
    const timings = await page.evaluate(() => window.profileCharts());
    await page.evaluate(() => window.disposeCharts());
    const dense = await page.evaluate(() => window.profileDense());
    assert.equal(await page.locator('.plot canvas, [role=status], .plot[tabindex], .plot[aria-describedby], .plot[aria-label]').count(), 0);
    await page.evaluate(() => { window.removeDetail = window.showBubbleDetail(); });
    await captureDetail(page, name, join(output, name + '-dense-bubbles.png'));
    await page.evaluate(() => window.removeDetail());
    assert.deepEqual(errors, []);
    const result = { name, version: browser.version(), controls, rendered, timings, dense };
    report.browsers.push(result);
    await writeFile(join(output,'dashboard-profile.json'), JSON.stringify(report, null, 2));
    console.log(name, timings.length, 'presets verified');
  } finally { await browser.close(); }
}
