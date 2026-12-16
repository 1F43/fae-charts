/** Supplies show bubble detail and verify batched geometry for tests that share this fixture. */

import { bubbleChart, categoryChart, createDashboardChart, histogramChart } from '@fae-suite/charts-cartesian/dashboard';

export function showBubbleDetail(drawing = { batchEqualSizes: true }, onReady) {
  let seed = 31841;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const points = Array.from({ length: 10000 }, () => {
    const x = (random() + random() + random()) / 3;
    return { x: x * 40, y: x * 14 + (random() + random() + random() - 1.5) * 13 - 4,
      size: 1 + Math.floor(random() * 19) };
  });
  const card = document.createElement('article');
  card.className = 'detail';
  const title = document.createElement('h2');
  title.textContent = 'Return and volatility';
  const note = document.createElement('p');
  note.textContent = '10,000 simulated observations · bubble area represents volume';
  const plot = document.createElement('div');
  plot.style.height = '460px';
  card.append(title, note, plot);
  document.body.append(card);
  const option = bubbleChart('Observations', points, { maxRadius: 3.2, ...drawing, color: '#217a8a' });
  option.xAxis = { ...option.xAxis, name: 'Volatility (%)', nameLocation: 'middle', nameGap: 30 };
  option.yAxis = { ...option.yAxis, name: 'Return (%)', nameLocation: 'middle', nameGap: 39 };
  const chart = createDashboardChart(plot, { ...option, animation: false, legend: { show: false },
    grid: { top: 15, bottom: 48, left: 57, right: 18, outerBoundsMode: 'none' } });
  if (onReady) chart.instance.on('finished', onReady);
  return () => { chart.dispose(); card.remove(); };
}

export function verifyBatchedGeometry() {
  const host = document.createElement('div');
  host.style.cssText = 'width:480px;height:260px';
  document.body.append(host);
  const red = '#bc3344', blue = '#235caa';
  const tests = [];
  function check(option, probes) {
    const chart = createDashboardChart(host, { ...option, animation: false, backgroundColor: '#fff' });
    try {
      const canvas = chart.instance.renderToCanvas({ pixelRatio: 1 });
      const context = canvas.getContext('2d');
      for (const [point, expected] of probes) {
        const [x,y] = chart.instance.convertToPixel({ gridIndex: 0 }, point);
        const rgb = context.getImageData(Math.round(x),Math.round(y),1,1).data;
        const color = '#' + [...rgb.slice(0,3)].map(v => v.toString(16).padStart(2,'0')).join('');
        tests.push({point, expected, color});
      }
    } finally { chart.dispose(); }
  }
  try {
    for (const horizontal of [false,true]) {
      const options = categoryChart(['One','Two','Three'], [
        {name:'A', values:[2,-2,3], color:red}, {name:'B', values:[2,-3,null], color:blue},
      ], {batchBars:true,stacking:'total',horizontal});
      const coords = (x,y) => horizontal ? [y,x] : [x,y];
      check(options, [[coords('One',1),red],[coords('One',3),blue],[coords('Two',-1),red],[coords('Two',-4),blue]]);
    }
    const options = histogramChart('Count', [
      {lower:0,upper:1,value:3},{lower:1,upper:2,value:-3},{lower:2,upper:3,value:2},
    ], { batchBins:true });
    options.color = [blue];
    check(options, [[[0.08,1],blue],[[0.92,1],blue],[[1.08,-1],blue],[[1.92,-1],blue],[[2.9,1],blue]]);
  } finally { host.remove(); }
  return tests;
}
