/** Exercises dashboard chart interactions inside the browser test suite. */

import assert from 'node:assert/strict';

export async function checkDashboardInteractions(page) {
  const host = page.locator('#host');
  const partialUpdate = await page.evaluate(async () => {
    const { createDashboardChart } = await import('/cartesian/dashboard/index.js');
    const host = document.querySelector('#host');
    const chart = createDashboardChart(host, style => ({
      animation: false,
      xAxis: { type: 'category', data: ['A', 'B', 'C'] }, yAxis: { type: 'value' },
      legend: {},
      series: [
        { type: 'bar', name: 'Actual', stack: 'total', data: [['A', 2], ['C', 7]], itemStyle: { color: style.accent } },
        { type: 'bar', name: 'Planned', stack: 'total', data: [['C', 4], ['B', 3]] },
      ],
    }), { interaction: { zoom: true } });
    try {
      const base = chart.instance.plot.rows[1].map(row => row.base);
      chart.instance.dispatchAction({ type: 'legendUnSelect', name: 'Planned' });
      chart.setOptions(style => ({ backgroundColor: style.background }), { notMerge: false });
      chart.setOptions({ animation: false }, { notMerge: false });
      const range = chart.tools.getRange();
      chart.refreshTheme({ background: '#eeffee' });
      return { base, range: !!range, marks: chart.instance.marks.length,
        background: chart.instance.getOption().backgroundColor, hidden: chart.instance.getOption().legend[0].selected.Planned };
    } finally { chart.dispose(); }
  });
  assert.deepEqual(partialUpdate, { base: [7, 0], range: true, marks: 2, background: '#eeffee', hidden: false });
  await page.evaluate(async () => {
    const { createDashboardChart, categoryChart } = await import('/cartesian/dashboard/index.js');
    window.dashboard = createDashboardChart(document.querySelector('#host'), categoryChart(['April','May','June'], [
      { name: 'Online', values: [1,2,3] }, { name: 'Store', values: [3,2,1] },
    ], { kind: 'area', stacking: 'percent' }), { reader: { label: 'Sales' }, init: { devicePixelRatio: 2 } });
  });
  const tip = host.getByRole('tooltip');
  const motion = await page.evaluate(async () => {
    const host = document.querySelector('#host');
    const root = document.documentElement;
    const original = root.getAttribute('animation-enabled');
    const { createDashboardChart, pieChart } = await import('/cartesian/dashboard/index.js');
    const area = host.cloneNode(false);
    area.removeAttribute('id');
    document.body.append(area);
    const slices = value => pieChart('Share', [{ name: 'Part', value }, { name: 'Other', value: 1 }]);
    const series = slices(1);
    root.setAttribute('animation-enabled','false');
    const chart = createDashboardChart(area,series);
    const canvas = area.querySelector('canvas');
    const settled = canvas.toDataURL();
    const moving = () => canvas.toDataURL() !== settled;
    try {
      const initial = moving();
      area.setAttribute('animation-enabled','true');
      await Promise.resolve();
      chart.setOptions(series);
      const unchanged = !moving();
      chart.setOptions(slices(3));
      const target = chart.instance.renderToCanvas({ pixelRatio: devicePixelRatio }).toDataURL();
      const nested = !moving() && target !== settled;
      area.setAttribute('animation-enabled','false');
      await Promise.resolve();
      const cancelled = canvas.toDataURL() !== target;
      chart.setOptions(series);
      return [initial,unchanged,nested,cancelled,moving()];
    } finally {
      chart.dispose(); area.remove();
      if (original == null) root.removeAttribute('animation-enabled');
      else root.setAttribute('animation-enabled',original);
    }
  });
  assert.deepEqual(motion,[false,true,true,false,false]);
  try {
    await host.hover({ position: { x: 250, y: 110 } });
    await tip.waitFor({ timeout: 3000 });
    assert.deepEqual(await tip.locator('.chart-tooltip__value').allTextContents(), ['2 (50%)','2 (50%)']);
    await host.press('Home');
    await tip.filter({ hasText: /April/ }).waitFor({ timeout: 3000 });
    await host.press('Escape');
    await tip.waitFor({ state: 'hidden', timeout: 3000 });
    await page.evaluate(() => window.dashboard.instance.dispatchAction({ type: 'legendUnSelect', name: 'Store' }));
    assert.equal(await page.evaluate(() => window.dashboard.instance.marks.length), 3);
    await page.evaluate(async () => {
      const { sunburstChart } = await import('/cartesian/dashboard/index.js');
      window.dashboard.setOptions(sunburstChart('Costs', [
        { name: 'Group', children: [{ name: 'Books', value: 7 }, { name: 'Pens', value: 3 }] },
        { name: 'Other', value: 5 },
      ]));
    });
    const point = name => page.evaluate(name => {
      const mark = window.dashboard.instance.marks.find(m => m.row.name === name);
      return mark && { x: mark.x, y: mark.y };
    },name);
    await host.click({ position: await point('Group') });
    assert.equal(await point('Other'), undefined);
    await host.click({ position: { x: 240, y: 120 } });
    assert.ok(await point('Other'));
    await page.evaluate(async () => {
      const { sankeyChart } = await import('/cartesian/dashboard/index.js');
      window.dashboard.setOptions(sankeyChart('Orders', [{ name: 'Start' },{ name: 'End' }],
        [{ source: 'Start', target: 'End', value: 15 }]));
    });
    const a = await point('Start'), b = await point('End');
    await host.hover({ position: { x: (a.x+b.x)/2, y: a.y } });
    await tip.waitFor({ timeout: 3000 });
    assert.match(await tip.textContent(), /Start.*End.*15/);
    const bounds = await host.boundingBox();
    await host.hover({ position: a });
    await page.mouse.down();
    await page.mouse.move(bounds.x+a.x+50, bounds.y+a.y, { steps: 4 });
    await page.mouse.up();
    assert.ok(Math.abs((await point('Start')).x-a.x-50) < 2);
    await host.hover();
    await page.mouse.wheel(0,-150);
    await page.waitForFunction(x => window.dashboard.instance.marks.find(m => m.row.name === 'End').x > x+1, b.x, { timeout: 3000 });
    await page.evaluate(() => window.dashboard.resetView());
    assert.ok(Math.abs((await point('End')).x-b.x) < 1);
  } finally {
    await page.evaluate(() => { window.dashboard.dispose(); delete window.dashboard; });
  }
  assert.equal(await host.locator('canvas,[role=tooltip]').count(),0);
}
