/** Exercises profile streaming in a real browser to check the mounted view. */

import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { freemem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from 'playwright-core';
import { keyProbe } from './keyProbe.mjs';
import { measureStreamingFrames } from './streamingFrames.mjs';

const packages = fileURLToPath(new URL('../packages/', import.meta.url));
const baseline = process.env.CHART_BASELINE;
const omitPaths = process.argv.includes('--omit-paths');
const profile = omitPaths || process.argv.includes('--profile');
const trials = Number(process.env.CHART_TRIALS ?? 3);
if (!Number.isInteger(trials) || trials < 1) throw new RangeError('CHART_TRIALS must be a positive integer.');
const engines = { chromium, firefox, webkit };

async function measure(browser, previous, capture) {
  const page = await browser.newPage();
  try {
    await page.route('http://charts.test/**', async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"@fae-suite/core/scroll":"/shared/scroll.js","@fae-suite/charts-core":"/core/index.js","@fae-suite/charts-cartesian":"/cartesian/index.js"}}</script>',
      });
      if (/^\/shared\/(?:[\w-]+\/)*[\w-]+\.js$/.test(pathname)) return route.fulfill({
        contentType: 'text/javascript', body: await readFile(new URL('../node_modules/@fae-suite/core/dist/' + pathname.slice('/shared/'.length), import.meta.url)),
      });
      const module = /^\/(cartesian|core)\/([\w./-]+\.js)$/.exec(pathname);
      if (!module || module[2].includes('..')) return route.abort();
      const file = previous ? resolve(baseline, module[1], module[2]) : resolve(packages, module[1], 'dist', module[2]);
      return route.fulfill({ contentType: 'text/javascript', body: await readFile(file) });
    });
    await page.goto('http://charts.test/');
    if (profile) await page.evaluate(async ({omitPaths, previous}) => {
      const { CartesianLineGeometry } = await import('/cartesian/cartesian/CartesianLineGeometry.js');
      const { CartesianChartRenderer } = await import('/cartesian/cartesian/CartesianChartRenderer.js');
      const { Canvas2DRenderContext: sharedCanvas, NumericSeriesBuffer, NumericSeriesIndex } = await import('@fae-suite/charts-core');
      const Canvas2DRenderContext = sharedCanvas ?? (await import('/cartesian/canvas/Canvas2DRenderContext.js')).Canvas2DRenderContext;
      const totals = window.streamingProfile = { vertices: 0 };
      let active = false;
      if (!previous) {
        const { GpuStrokes } = await import('/core/canvas/GpuStrokes.js');
        const gpu = GpuStrokes.prototype.draw;
        totals.gpuAttempts = totals.gpuDraws = totals.gpuMs = 0;
        GpuStrokes.prototype.draw = function (...args) {
          const start = performance.now();
          const result = gpu.apply(this,args);
          if (active) {
            totals.gpuAttempts++;
            totals.gpuMs += performance.now()-start;
            totals.gpuDraws += Number(result);
          }
          return result;
        };
      }
      const append = NumericSeriesBuffer.prototype.append;
      NumericSeriesBuffer.prototype.append = function (...args) {
        active = true;
        return append.apply(this, args);
      };
      function time(Type, method) {
        const original = Type.prototype[method];
        totals[method] = 0;
        Type.prototype[method] = function (...args) {
          if (!active) return original.apply(this, args);
          const start = performance.now();
          const result = method === 'drawPath' && omitPaths ? undefined : original.apply(this, args);
          totals[method] += performance.now() - start;
          if (method === 'drawPath') totals.vertices += args[0].length;
          return result;
        };
      }
      time(CartesianLineGeometry, 'getSegments');
      time(Canvas2DRenderContext, 'drawPath');
      time(NumericSeriesIndex, 'update');
      time(CartesianChartRenderer, 'setOptions');
      if (CartesianChartRenderer.prototype.replaceSeriesData) time(CartesianChartRenderer, 'replaceSeriesData');
      time(CartesianChartRenderer, 'renderBase');
    }, {omitPaths, previous});
    if (capture) await page.exposeFunction('captureStream', async () => {
      if (browser.browserType().name() === 'webkit') {
        await page.setViewportSize({width: 890, height: 560});
        await page.screenshot({path: capture});
      } else await page.locator('article').screenshot({path: capture});
    });
    if (process.argv.includes('--verify-strokes') && !previous) {
      const { checkStrokePixels } = await import('./strokePixels.mjs');
      await checkStrokePixels(page);
    }
    if (process.argv.includes('--pixels-only')) return {};
    const palette = process.env.CHART_COLORS === 'mixed' ? ['#146f86','#a14157','#82569d','#39855b',
      '#bb7325','#384fa4','#b94d86','#478686','#7d6618','#596794','#af5055','#24629b',
      '#638b44','#975a32','#75568d','#445d70'] : undefined;
    const readInput = process.argv.includes('--input') && await keyProbe(page);
    const freeBefore = profile && Math.round(freemem() / 1048576);
    const frames = await measureStreamingFrames(page, { palette, capture: Boolean(capture), input: Boolean(readInput), signal: process.env.CHART_SIGNAL });
    const input = readInput && await readInput();
    const perBatch = profile && await page.evaluate(batches =>
      Object.fromEntries(Object.entries(window.streamingProfile).map(([key, sum]) => [key, sum / batches])), frames.batches);
    return { ...frames, ...(input && { input }), ...(perBatch && { perBatch,
      freeHostMiBBefore: freeBefore, freeHostMiBAfter: Math.round(freemem() / 1048576) }) };
  } finally {
    await page.close();
  }
}

for (const [name, engine] of Object.entries(engines)) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  const browser = await engine.launch(name === 'chromium'
    ? (process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }) : {});
  try {
    for (let trial = 0; trial < trials; trial++) {
      const order = baseline ? (trial % 2 === 0 ? [true, false] : [false, true]) : [false];
      for (const previous of order) {
        const capture = process.env.CHART_SHOTS && trial === 0 ? join(process.env.CHART_SHOTS,
          name + '-' + (previous ? 'previous' : 'current') + '-' + (process.env.CHART_COLORS ?? 'plain') + '.png') : undefined;
        const result = await measure(browser, previous, capture);
        console.log(JSON.stringify({ engine: name, version: browser.version(), trial: trial + 1,
          build: previous ? 'baseline' : 'current', omitPaths, ...result }));
      }
    }
  } finally {
    await browser.close();
  }
}
