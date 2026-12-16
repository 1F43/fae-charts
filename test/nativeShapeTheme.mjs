/** Verifies that native chart shapes reflect theme changes in the browser. */

import assert from 'node:assert/strict';

export async function checkNativeShapeTheme(page) {
  const result = await page.evaluate(async () => {
    const { surfaceCorners } = await import('@fae-suite/charts-core');
    const { createCartesianChart, Canvas2DRenderContext } = await import('@fae-suite/charts-cartesian');
    const host = document.createElement('div');
    host.style.cssText = 'width:360px;height:200px;--corner-radius:8px;--card-radius:13px';
    host.setAttribute('animation-enabled', 'false');
    host.style.borderRadius = surfaceCorners;
    document.body.append(host);
    const series = { id: 'counts', name: 'Counts', color: '#9682cf', type: 'bar',
      data: [{ x: 1, y: 4 }, { x: 2, y: 6 }, { x: 3, y: 5 }] };
    const prototype = Canvas2DRenderContext.prototype;
    const draw = prototype.drawRoundedRect;
    const radii = [];
    prototype.drawRoundedRect = function (x, y, width, height, paint) {
      radii.push(paint.radius);
      return draw.call(this, x, y, width, height, paint);
    };
    async function paintedRadii() {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return [...new Set(radii.splice(0))];
    }
    let chart;
    try {
      chart = createCartesianChart(host, { series: [series] });
      const inherited = await paintedRadii();
      const radius = () => getComputedStyle(host.querySelector('canvas')).borderTopLeftRadius;
      const inheritedSurface = radius() === getComputedStyle(host).borderTopLeftRadius;
      host.style.setProperty('--chart-surface-radius', 'var(--card-radius)');
      host.style.setProperty('--chart-mark-radius', '0px');
      chart.refreshTheme();
      const square = await paintedRadii();
      chart.setOptions({ series: [{ ...series, barStyle: { radius: 2 } }] });
      return { inherited, inheritedSurface, surface: radius(), square, explicit: await paintedRadii() };
    } finally {
      prototype.drawRoundedRect = draw;
      chart?.dispose();
      host.remove();
    }
  });
  assert.deepEqual(result, { inherited: [8], inheritedSurface: true, surface: '13px', square: [0], explicit: [2] });
}
