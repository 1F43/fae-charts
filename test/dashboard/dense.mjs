/** Measures dense with repeatable workloads to compare performance. */

import { createDashboardChart, bubbleChart, categoryChart, histogramChart } from '@fae-suite/charts-cartesian/dashboard';

export async function profileDense(only, observe, includeCircles = true) {
  const labels = Array.from({ length: 500 }, (_, i) => String(i));
  const cases = [
    ...[false, true].map(batchBars => [batchBars ? '4 × 500 batched stacked categories' : '4 series × 500 stacked categories', t => categoryChart(labels, Array.from({ length: 4 }, (_, s) => ({
      name: String(s), values: labels.map((_, i) => 10 + Math.sin(i / 13 + s + t / 12) * 8),
    })), { stacking: 'total', batchBars })]),
    ...[false, true].map(batchBins => [batchBins ? '2,000 batched histogram bins' : '2,000 histogram bins', t => histogramChart('Samples', Array.from({ length: 2000 }, (_, i) => ({
      lower: i, upper: i + 1, value: 1.2 + Math.cos(i / 130 + t / 20),
    })), { batchBins })]),
    ...[
      ['10,000 individual bubbles', {}],
      ['10,000 interactive circles', { renderer: 'circles' }],
      ['10,000 equal-size batched bubbles', { batchEqualSizes:true }],
    ].map(([name, drawing]) => [name, t => bubbleChart('Markets', Array.from({ length: 10000 }, (_, i) => ({
      x: i % 100, y: Math.floor(i / 100), size: (i + t) % 19 + 1,
    })), { maxRadius: 4, ...drawing })]),
  ];
  const host = document.createElement('div');
  host.style.cssText = 'width:900px;height:400px';
  document.body.append(host);
  const result = [];
  try {
    for (const [name, make] of cases) {
      if ((only && name !== only) || (!includeCircles && name === '10,000 interactive circles')) continue;
      const option = phase => ({ ...make(phase), animation: false });
      const chart = createDashboardChart(host, option(0), { autoResize: false });
      try {
        const samples = [], built = [], submitted = [];
        for (let i = 0; i < 13; i++) {
          if (i === 3) await observe?.(true);
          const start = performance.now();
          const finished = new Promise(resolve => {
            function onFinish() { chart.instance.off('finished', onFinish); resolve(); }
            chart.instance.on('finished', onFinish);
          });
          const next = option(i + 1);
          const ready = performance.now();
          chart.setOptions(next, { notMerge: false });
          const sent = performance.now();
          await finished;
          await new Promise(resolve => requestAnimationFrame(resolve));
          if (i >= 3) {
            samples.push(performance.now() - start);
            built.push(ready - start);
            submitted.push(sent - ready);
          }
        }
        await observe?.(false);
        const median = values => {
          values.sort((a, b) => a - b);
          return (values[4] + values[5]) / 2;
        };
        result.push({ name, medianMs: median(samples), maxMs: samples.at(-1),
          prepareMedianMs: median(built), submitMedianMs: median(submitted) });
      } finally {
        chart.dispose();
      }
    }
  } finally { host.remove(); }
  return result;
}
