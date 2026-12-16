/** Runs interaction and visual-output assertions against mounted charts in a browser. */

import assert from 'node:assert/strict';
import { checkDashboardInteractions } from './dashboardInteractions.mjs';
import { checkNativeShapeTheme } from './nativeShapeTheme.mjs';
import { measureStreamingFrames } from './streamingFrames.mjs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, firefox, webkit } from 'playwright-core';

const engine = { chromium, firefox, webkit }[process.env.CHART_BROWSER ?? 'chromium'];
if (!engine) throw new Error('Select chromium, firefox or webkit.');
const browser = await engine.launch(engine === chromium ? {
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader'],
} : {});
try {
  console.log(engine.name(), browser.version());
  const page = await browser.newPage();
  const errors = [];
  const requested = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://charts.test/**', async route => {
    const { pathname } = new URL(route.request().url());
    requested.push(pathname);
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html>
<meta charset="utf-8"><script type="importmap">{"imports":{"@fae-suite/core/scroll":"/shared/scroll.js","@fae-suite/charts-core":"/core/index.js","@fae-suite/charts-cartesian":"/cartesian/index.js","@fae-suite/charts-cartesian/heatmap":"/cartesian/heatmap/index.js","@fae-suite/charts-spatial":"/spatial/index.js"}}</script>
<link rel="stylesheet" href="/tooltip.css"><div id="host" style="width:480px;height:240px"></div>` });
    if (pathname === '/tooltip.css') return route.fulfill({ contentType: 'text/css', body:
      (await readFile(new URL('../packages/cartesian/styles/tooltip.css', import.meta.url), 'utf8'))
        .replace('@fae-suite/core/scroll.css', '/shared/scroll.css')
        .replace('@fae-suite/charts-core/chart.css', '/chart.css') });
    if (pathname === '/chart.css') return route.fulfill({ contentType: 'text/css',
      body: await readFile(new URL('../packages/core/styles/chart.css', import.meta.url), 'utf8') });
    if (/^\/shared\/(?:[\w-]+\/)*[\w-]+\.(js|css)$/.test(pathname)) {
      const file = pathname.slice('/shared/'.length);
      const css = file.endsWith('.css');
      return route.fulfill({ contentType: css ? 'text/css' : 'text/javascript',
        body: await readFile(new URL('../node_modules/@fae-suite/core/' + (css ? 'styles/' : 'dist/') + file, import.meta.url)) });
    }
    const module = /^\/(core|cartesian|spatial)\/([\w/.-]+\.js)$/.exec(pathname);
    if (!module || module[2].includes('..')) return route.abort();
    const file = process.env.CHART_MODULE_ROOT
      ? resolve(process.env.CHART_MODULE_ROOT, module[1], module[2])
      : new URL(`../packages/${module[1]}/dist/${module[2]}`, import.meta.url);
    return route.fulfill({ contentType: 'text/javascript', body: await readFile(file) });
  });
  await page.goto('http://charts.test/');
  const failedMount = await page.evaluate(async () => {
    const { createCartesianPanes } = await import('@fae-suite/charts-cartesian');
    const host = document.querySelector('#host');
    const series = [{ id: 'a', name: 'A', color: 'blue', data: [{ x: 0, y: 1 }] }];
    const errors = [];
    let splitters = 0;
    try {
      createCartesianPanes(host, { panes: [{ series }, { series: [...series, ...series] }], splitter() {
        splitters++;
        return { dispose() { splitters--; } };
      } });
    } catch (error) { errors.push(error.message); }
    try {
      createCartesianPanes(host, { panes: [{ series }, { series }], splitter() { throw new Error('Splitter unavailable.'); } });
    } catch (error) { errors.push(error.message); }
    return { errors, splitters, children: host.childElementCount };
  });
  assert.deepEqual(failedMount, {
    errors: ['Cartesian series IDs must be nonempty and unique: a', 'Splitter unavailable.'], splitters: 0, children: 0,
  });
  await page.evaluate(async () => {
    const { createCartesianChart } = await import('@fae-suite/charts-cartesian');
    const host = document.body.appendChild(document.createElement('div'));
    host.style.cssText = 'width:180px;height:120px';
    const series = Array.from({ length: 24 }, (_, i) => ({
      id: 'series-' + i, name: 'Chart series ' + i, data: [{ x: 0, y: i }],
    }));
    window.legendCheck = { host, chart: createCartesianChart(host, { series, legend: true }) };
  });
  await page.locator('.chart-series-legend + .ui-overlay-thumb:not([hidden])').waitFor({ state: 'attached' });
  assert.deepEqual(await page.evaluate(() => {
    const { host, chart } = window.legendCheck;
    const viewport = host.querySelector('.chart-series-legend');
    const thumb = getComputedStyle(viewport.nextElementSibling);
    const result = [getComputedStyle(viewport).scrollbarWidth, thumb.height, thumb.borderTopLeftRadius];
    chart.dispose();
    host.remove();
    return result;
  }), ['none', '3px', '1.5px']);
  await checkNativeShapeTheme(page);
  await checkDashboardInteractions(page);
  await page.evaluate(async () => {
    const { createCartesianChart } = await import('@fae-suite/charts-cartesian');
    const series = { id: 'trend', name: 'Trend', color: '#f01536', data: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] };
    window.chart = createCartesianChart(document.querySelector('#host'), { series: [series], showLinePoints: true });
    window.series = series;
  });
  await page.waitForFunction(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas?.width || !canvas.height) return false;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 200 && pixels[i+1] < 60 && pixels[i+2] < 100) return true;
  });
  await page.locator('canvas').first().hover({ position: { x: 220, y: 100 } });
  await page.getByRole('tooltip').waitFor({ state: 'visible' });
  await page.locator('canvas').first().focus();
  assert.match(await page.getByRole('group', { name: 'Chart' }).getAttribute('aria-keyshortcuts'), /Home End/);
  assert.match(await page.locator('[id^="chart-description-"]').textContent(), /Visible series: Trend.*Left and Right/);
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  assert.match(await page.getByRole('status').textContent(), /Trend 1/);
  if (engine === chromium) {
    const session = await page.context().newCDPSession(page);
    try {
      const { nodes } = await session.send('Accessibility.getFullAXTree');
      const chart = nodes.find(node => node.role.value === 'group' && node.name?.value === 'Chart');
      assert.match(chart?.description?.value ?? '', /Visible series: Trend.*Left and Right/);
      assert.ok(nodes.some(node => node.role.value === 'status' && node.properties?.some(
        property => property.name === 'live' && property.value.value === 'polite')));
      assert.ok(nodes.some(node => node.role.value === 'StaticText' && /Trend 1/.test(node.name?.value)));
    } finally { await session.detach(); }
  }
  const png = await page.evaluate(async () => {
    const bitmap = await createImageBitmap(await window.chart.exportPng(true));
    try { return [bitmap.width, bitmap.height]; } finally { bitmap.close(); }
  });
  assert.deepEqual(png, [960, 480]);
  await page.keyboard.press('Escape');
  for (const type of ['bar', 'scatter']) {
    await page.evaluate(type => {
      window.before = document.querySelector('canvas').toDataURL();
      const series = { ...window.series, type: type === 'bar' ? 'bar' : 'line', lineVisible: type !== 'scatter' };
      window.chart.setOptions({ series: [series], showLinePoints: true });
      document.querySelector('#host').style.width = '360px';
    }, type);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas');
      return canvas.width === 720 && canvas.toDataURL() !== window.before;
    });
  }
  for (const type of ['candlestick', 'ohlc']) {
    await page.evaluate(async type => {
      window.chart.setOptions({
        series: [{
          type, id: 'price', name: 'Price', upColor: '#00bb55', downColor: '#bf2255',
          data: [
            { time: 2, open: 14, high: 20, low: 9, close: 10 },
            { time: 1, open: 8, high: 18, low: 3, close: 15 },
          ],
        }],
      });
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    }, type);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('canvas');
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let green = 0, red = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] < 128) continue;
        if (pixels[i + 1] - pixels[i] > 55 && pixels[i + 1] - pixels[i + 2] > 25) green++;
        if (pixels[i] - pixels[i + 1] > 55 && pixels[i] - pixels[i + 2] > 35) red++;
      }
      return green && red && canvas.toDataURL() !== window.before;
    });
    const viewport = await page.evaluate(() => {
      window.before = document.querySelector('canvas').toDataURL();
      return window.chart.model.getVisibleDomains();
    });
    assert.ok(viewport.y.min <= 3 && viewport.y.max >= 20);
    await page.locator('canvas').first().hover({position: {x: 130, y: 100}});
    const tip = page.getByRole('tooltip');
    await tip.getByText('Close', { exact: true }).waitFor({ timeout: 3000 });
    assert.deepEqual(await tip.locator('.chart-tooltip__name').allTextContents(), ['Open', 'High', 'Low', 'Close']);
    assert.deepEqual(await tip.locator('.chart-tooltip__value').allTextContents(), ['8', '18', '3', '15']);
  }
  const timings = await page.evaluate(async () => {
    const { createCartesianChart, linkCartesianCharts } = await import('@fae-suite/charts-cartesian');
    const host = document.querySelector('#host');
    const peerHost = host.cloneNode(false);
    peerHost.removeAttribute('id');
    host.after(peerHost);
    const count = 100_000;
    const xValues = Float64Array.from({ length: count }, (_, i) => i);
    const yValues = Float64Array.from(xValues, i => Math.sin(i / 100) * 100);
    const series = [{ id: 'dense', name: 'Dense', color: 'red', numericData: { xValues, yValues, ownership: 'borrow' } }];
    const chart = window.chart;
    chart.setOptions({ series, legend: true, tooltip: false });
    const peer = createCartesianChart(peerHost, { series, tooltip: false });
    const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await nextFrame();
    const unlink = linkCartesianCharts([chart, peer]);
    try {
      chart.model.setInteractionDomains({ x: { min: 2000, max: 5000 } });
      chart.invalidate();
      await nextFrame();
      if (peer.model.getVisibleDomains().x.min !== 2000) throw new Error('Peer domain did not follow.');
      chart.model.setDataCursorAt(4000);
      if (peer.model.getTooltipDatumSnapshot()?.key !== 4000) throw new Error('Peer cursor did not follow.');
      const button = host.querySelector('button');
      button.click();
      if (button.getAttribute('aria-pressed') !== 'false') throw new Error('Legend failed to hide series.');
      if (!host.querySelector('[id^="chart-description-"]').textContent.includes('No visible series')) throw new Error('Hidden series was announced.');
      button.click();
      await nextFrame();
      chart.model.resetView();
      chart.invalidate();
      await nextFrame();
      const rect = host.getBoundingClientRect();
      const canvas = host.querySelector('canvas');
      const baseBefore = canvas.toDataURL();
      const durations = [];
      for (let i = 0; i < 100; i++) {
        const start = performance.now();
        for (let j = 0; j < 20; j++) canvas.dispatchEvent(new PointerEvent('pointermove', {
          clientX: rect.left + 80 + (i * 7 + j) % 200, clientY: rect.top + 100,
        }));
        durations.push((performance.now() - start) / 20);
      }
      await nextFrame();
      if (canvas.toDataURL() !== baseBefore) throw new Error('Line hover changed the base plane.');
      durations.sort((a, b) => a - b);
      return { records: count, pointerDispatches: 2000, medianMs: durations[49], p95Ms: durations[94] };
    } finally { unlink(); peer.dispose(); peerHost.remove(); }
  });
  console.log('Publication to canvas draw, including frame wait:', await measureStreamingFrames(page));
  console.log('Dense linked charts, synchronous pointer dispatch (frame presentation excluded):', timings);
  await page.evaluate(() => { window.chart.dispose(); window.chart.dispose(); });
  assert.equal(await page.locator('#host > *').count(), 0);
  assert.deepEqual(errors, []);
  const unexpected = requested.filter(path => path !== '/core/canvas/webglProgram.js' &&
    /advanced|trading|financial|heatmap|spatial|webgl|GpuVolume|canvaskit|\.wasm/i.test(path));
  assert.deepEqual(unexpected, []);
  const volumeBackend = await page.evaluate(async () => {
    const host = document.querySelector('#host');
    const { createHeatmapChart } = await import('@fae-suite/charts-cartesian/heatmap');
    const heatmap = createHeatmapChart(host, { xAxis: { categories: ['A'] }, yAxis: { categories: ['B'] },
      cells: [{ xIndex: 0, yIndex: 0, value: 3 }], colorScale: { min: 0, max: 4, colors: ['blue', 'red'] } });
    try {
      const bitmap = await createImageBitmap(await heatmap.exportPng());
      bitmap.close();
    } finally { heatmap.dispose(); }
    const { createSpatialChart, isosurfaceSeries, volumeSeries } = await import('@fae-suite/charts-spatial');
    const options = { series: [{ id: 's', name: 'S', type: 'scatter',
      data: [{ x: 1, y: 1, z: 1 }] }], style: { backgroundColor: 'white', gridColor: 'gray', axisColor: 'black',
      textColor: 'black', textMutedColor: 'gray', pointColors: ['red'], hoverColor: 'blue', fontSize: 12 } };
    const spatial = createSpatialChart(host, options);
    const grid = { x: [0, 1], y: [0, 1], z: [0, 1], values: [0, 1, 0, 1, 0, 1, 0, 1] };
    const ink = { color: 'red', lowColor: 'red' };
    const mesh = isosurfaceSeries('surface', 'Isosurface', grid, 0.5, ink);
    const volume = volumeSeries('field', 'Volume', grid, { ...ink, opacity: 0.8 });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    async function checkSpatialPixels(series) {
      spatial.setOptions({ ...options, series: [series] });
      const bitmap = await createImageBitmap(await spatial.exportPng());
      try {
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
        const hasRed = data.some((red, index) => index % 4 === 0 &&
          red - Math.max(data[index + 1], data[index + 2]) > 20);
        if (!hasRed) throw new Error(`${series.name} produced no visible red pixels.`);
      } finally { bitmap.close(); }
    }
    try {
      await checkSpatialPixels(options.series[0]);
      await checkSpatialPixels(mesh);
      await checkSpatialPixels(volume);
      return spatial.model.getVolumeBackend();
    } finally { spatial.dispose(); }
  });
  if (engine === chromium) assert.equal(volumeBackend, 'gpu', 'The volume must use WebGL2 in Chromium.');
  assert.equal(await page.locator('#host > *').count(), 0);
  assert.deepEqual(errors, []);
  const graphics = await page.evaluate(async () => {
    const { SpatialChartModel, WebGL2SpatialRenderer } = await import('@fae-suite/charts-spatial');
    const canvas = document.createElement('canvas');
    const states = [];
    const renderer = new WebGL2SpatialRenderer({ onContextChange: state => states.push(state) });
    if (!renderer.attach(canvas)) return 'WebGL2 unavailable';
    const gl = canvas.getContext('webgl2');
    const style = { backgroundColor: 'black', pointColors: ['red'], gridColor: 'gray', axisColor: 'white',
      textColor: 'white', textMutedColor: 'gray', hoverColor: 'yellow', fontSize: 12 };
    const series = [{ id: 's', name: 'S', type: 'scatter', pointSize: 12,
      data: [{ x: 1, y: 1, z: 1 }, { x: 2, y: 2, z: 2 }] }];
    const model = new SpatialChartModel({ style, series });
    const contextLoss = gl.getExtension('WEBGL_lose_context');
    function contextEvent(name, action) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          canvas.removeEventListener(name, received);
          reject(new Error(`Timed out waiting for ${name}.`));
        }, 5000);
        function received() {
          clearTimeout(timer);
          resolve();
        }
        canvas.addEventListener(name, received, { once: true });
        action();
      });
    }
    function assertScatterPixels(drawStyle, channel) {
      if (!renderer.render(model, drawStyle, 128, 96)) throw new Error('Spatial renderer skipped the frame.');
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const other = 2 - channel;
      if (!pixels.some((value, i) => i % 4 === channel && value > 180 && pixels[i - channel + other] < 30)) {
        throw new Error(`Spatial points produced no pixels in color channel ${channel}.`);
      }
    }
    function assertNoGlError(stage) {
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error(`${stage} produced WebGL error 0x${error.toString(16)}.`);
    }
    document.body.append(canvas);
    try {
      assertScatterPixels(style, 0);
      assertNoGlError('Initial spatial draw');
      if (contextLoss) {
        await contextEvent('webglcontextlost', () => contextLoss.loseContext());
        if (!gl.isContextLost() || renderer.render(model, style, 128, 96)) {
          throw new Error('The spatial renderer did not suspend drawing after context loss.');
        }
        const loss = gl.getError();
        if (loss !== gl.CONTEXT_LOST_WEBGL && loss !== gl.NO_ERROR) throw new Error(`Unexpected WebGL loss status: ${loss}.`);
        const nextStyle = { ...style, pointColors: ['blue'] };
        model.setOptions({ style: nextStyle, series });
        await new Promise(resolve => requestAnimationFrame(resolve));
        await contextEvent('webglcontextrestored', () => contextLoss.restoreContext());
        if (states.join(',') !== 'lost,restored') throw new Error(`Unexpected WebGL context states: ${states.join(',')}.`);
        assertNoGlError('Spatial context restoration');
        assertScatterPixels(nextStyle, 2);
        assertNoGlError('Restored spatial draw');
      }
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      renderer.dispose();
      gl.useProgram(null);
      if (gl.isProgram(program)) throw new Error('Spatial program cleanup failed.');
      assertNoGlError('Spatial program cleanup');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return { driver: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        recovered: states.at(-1) === 'restored' };
    } finally { model.dispose(); renderer.dispose(); canvas.remove(); }
  });
  if (engine === chromium) assert.equal(graphics.recovered, true, 'Chromium must exercise WebGL2 context restoration.');
  console.log('Spatial graphics:', graphics);
  console.log('Cartesian, OHLC, heatmap, spatial, keyboard, legend, linked charts, PNG export and disposal passed.');
} finally { await browser.close(); }
