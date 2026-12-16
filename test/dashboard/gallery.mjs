/** Measures gallery with repeatable workloads to compare performance. */

import { createDashboardChart } from '@fae-suite/charts-cartesian/dashboard';
import { examples } from './examples.mjs';

import { showBubbleDetail, verifyBatchedGeometry } from './detail.mjs';
import { profileDense } from './dense.mjs';

import { measureSmallBubbles, pickCircle } from './pickCircle.mjs';

window.measureSmallBubbles = measureSmallBubbles;
window.pickCircle = pickCircle;
window.profileDense = profileDense;
window.showBubbleDetail = showBubbleDetail;
window.verifyBatchedGeometry = verifyBatchedGeometry;
const main = document.querySelector('main');
const charts = [];
for (const [name, make] of examples) {
  const card = document.createElement('article');
  const title = document.createElement('h2');
  title.textContent = name;
  const host = document.createElement('div');
  host.className = 'plot';
  card.append(title, host);
  main.append(card);
  const timed = phase => style => ({ ...make(phase, style), animation: false });
  let chart;
  try { chart = createDashboardChart(host, timed(0), { reader: { label: name } }); }
  catch (error) { throw new Error(name + ": " + error.stack); }
  charts.push({ name, chart, timed });
}

window.checkShapeTheme = () => {
  const { chart } = charts[0];
  const host = chart.instance.getDom();
  const viewport = chart.instance.viewport;
  const firstBar = () => chart.instance.marks[0].radius;
  const before = firstBar();
  const frame = getComputedStyle(viewport).borderTopLeftRadius;
  const tip = chart.instance.getOption().tooltip[0].borderRadius;
  host.style.setProperty('--chart-mark-radius','0px');
  host.style.setProperty('--chart-tooltip-radius','0.75rem');
  host.style.setProperty('--chart-surface-radius','3px');
  chart.refreshTheme();
  const square = firstBar(), tooltip = chart.instance.getOption().tooltip[0].borderRadius;
  const surface = getComputedStyle(viewport).borderTopLeftRadius;
  for (const key of ['--chart-mark-radius','--chart-tooltip-radius','--chart-surface-radius']) host.style.removeProperty(key);
  chart.refreshTheme();
  return {before,frame,tip,square,tooltip,surface,restored:firstBar()};
};

window.profileCharts = async () => {
  const results = [];
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  for (const { name, chart, timed } of charts) {
    const times = [], frames = [];
    for (let i = 0; i < 23; i++) {
      const start = performance.now();
      chart.setOptions(timed(i % 7), { notMerge: false });
      const submitted = performance.now();
      await frame();
      if (i >= 3) { times.push(submitted - start); frames.push(performance.now() - start); }
    }
    times.sort((a,b) => a-b); frames.sort((a,b) => a-b);
    results.push({ name, updateMedianMs: times[9], updateP95Ms: times[18], frameMedianMs: frames[9], frameP95Ms: frames[18] });
    chart.setOptions(timed(0));
  }
  return results;
};
window.verifyCharts = () => charts.map(({ chart, name }) => {
  const canvas = chart.instance.renderToCanvas({ pixelRatio: 1 });
  const data = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
  let colorPixels = 0;
  for (let y = Math.ceil(canvas.height * 0.26); y < canvas.height * 0.76; y++) {
    for (let x = Math.ceil(canvas.width * 0.14); x < canvas.width * 0.86; x++) {
      const i = (y * canvas.width + x) * 4;
      if (data[i+3] > 10 && Math.max(data[i],data[i+1],data[i+2]) - Math.min(data[i],data[i+1],data[i+2]) > 32) colorPixels++;
    }
  }
  return {name, colorPixels, png: chart.instance.getDataURL({type:'png'}).startsWith('data:image/png')};
});
window.verifyControls = async () => {
  const { chart, timed } = charts[0];
  const host = chart.instance.getDom();
  host.focus();
  host.dispatchEvent(new KeyboardEvent('keydown', {key: 'Home', bubbles: true}));
  const status = document.getElementById(host.getAttribute('aria-describedby')).parentElement.querySelector('[role=status]');
  const spoken = status.textContent;
  host.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  const cleared = status.textContent === '';
  chart.instance.dispatchAction({type: 'legendUnSelect', name: 'Rates'});
  const hidden = chart.instance.getOption().legend[0].selected.Rates === false;
  chart.instance.dispatchAction({type: 'legendSelect', name: 'Rates'});
  host.style.setProperty('--chart-text', '#123456');
  chart.refreshTheme();
  const themed = chart.instance.getOption().textStyle.color === '#123456';
  host.style.removeProperty('--chart-text');
  chart.refreshTheme();
  host.style.width = '220px';
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const resized = chart.instance.getWidth() === 220;
  host.style.removeProperty('width');
  chart.instance.resize();
  chart.setOptions(timed(0));
  host.blur();
  const named = host.getAttribute('aria-label') === charts[0].name;
  return { spoken, cleared, hidden, themed, resized, named };
};
window.disposeCharts = () => charts.forEach(({ chart }) => chart.dispose());
