/** Checks hierarchy totals, category-key stability, and validation in dashboard data builders. */

import assert from 'node:assert/strict';
import test from 'node:test';
import { binSamples, summarizeBox, categoryChart, waterfallChart, bubbleChart, boxPlotChart, histogramChart, rangeBandChart, pieChart, radarChart } from '@fae-suite/charts-cartesian/dashboard/options';
import { funnelChart, treemapChart, sunburstChart, sankeyChart, mapChart, violinChart } from '@fae-suite/charts-cartesian/dashboard/options';

test('new builders preserve hierarchy totals and reject ambiguous or invalid domain data', () => {
  const tree = [{ name: 'Branch', children: [{ name: 'A', value: 3 }, { name: 'B', value: 5 }] }];
  const theme = { background: 'Canvas', border: 'GrayText', text: 'CanvasText', accent: 'Highlight', palette: ['Highlight'] };
  assert.equal(treemapChart('Tree', tree)(theme).series[0].data[0].value, 8);
  assert.equal(sunburstChart('Tree', tree)(theme).series[0].data[0].children.length, 2);
  assert.throws(() => sankeyChart('Flow', [{ name: 'A' }, { name: 'B' }],
    [{ source: 'A', target: 'B', value: 2 }, { source: 'B', target: 'A', value: 1 }]), RangeError);
  assert.throws(() => funnelChart('Funnel', [{ name: 'A', value: -1 }]), RangeError);
  assert.throws(() => mapChart('Map', 'map', [{ name: 'A', value: Infinity }]), RangeError);
  const series = violinChart('Density', [{ name: 'Equal', samples: [2, 2, 2] }])(theme).series;
  assert.equal(series.data[0].value[3], 2);
  assert(series.data[0].value[2] > series.data[0].value[1]);
});

test('category keys survive repeated labels, gaps and signed percentage stacking', () => {
  const labels = ['one','two','three'].map(key => ({ key, label: 'Desk' }));
  const options = categoryChart(labels, [{name:'A',values:[-2,4,null]}, {name:'B',values:[-6,4,0]},
    {name:'C',stack:'other',values:[2,-4,3]}], { horizontal:true, stacking:'percent' });
  assert.equal(options.yAxis.axisLabel.formatter('two'), 'Desk');
  assert.deepEqual(options.series.map(s => s.data.map(d => d[1])), [[-25,50,'-'],[-75,50,0],[100,-100,100]]);
  assert.equal(options.series[0].data[2][0], 'three');
  assert.throws(() => categoryChart(['Q','Q'], []), RangeError);
});

test('sample bins handle the final boundary, gaps in observations and unequal widths', () => {
  const samples = [-1,0,1,2,5,6,NaN];
  assert.deepEqual(binSamples(samples,[0,2,5]).map(b=>b.value), [2,2]);
  const density = binSamples(samples,[0,2,5],true);
  assert.equal(density.reduce((sum,b)=>sum+b.value*(b.upper-b.lower),0),1);
  assert.throws(() => binSamples([], [1,1]), RangeError);
  assert.throws(() => histogramChart('A', [{lower:1,upper:3,value:1},{lower:2,upper:4,value:2}]), RangeError);
});

test('waterfalls preserve signs across zero, subtotals and a nonzero opening balance', () => {
  const bars = waterfallChart('Net',[{label:'Loss',change:-8},{label:'Subtotal',total:true},{label:'Recovery',change:2}],{start:5}).series[0].data;
  assert.deepEqual(bars.map(b=>b.value.slice(1,3)), [[-3,5],[-3,0],[-3,-1]]);
  assert.notEqual(bars[0].itemStyle.color,bars[2].itemStyle.color);
});

test('bubble area is proportional to the value and missing bands retain their coordinate', () => {
  const size = bubbleChart('Volume',[],{maxSize:16,maxRadius:8}).series[0].symbolSize;
  assert.equal(size([0,0,16])**2 / size([0,0,4])**2,4);
  assert.deepEqual(rangeBandChart('Range',[{x:1,range:null}]).series[0].data[0],[1,'-','-','-']);
  assert.throws(() => boxPlotChart('Box',[{label:'Q',values:[0,3,1,4,5]}]),RangeError);
  assert.throws(() => pieChart('Mix',[{name:'Loss',value:-1}]),RangeError);
  assert.throws(() => radarChart([],[]),RangeError);
});

test('batching retains exact bubble diameters and falls back with continuous sizes', () => {
  const points = Array.from({length:40}, (_, i) => ({x:i,y:i,size:i+1}));
  const options = {batchEqualSizes:true, maxRadius:8, maxSize:40};
  const many = bubbleChart('Orders',points,options);
  assert.equal(many.series.length,1);
  assert.equal(typeof many.series[0].symbolSize,'function');
  const [zero] = bubbleChart('Orders',[{x:0,y:1,size:0}],options).series;
  assert.equal(zero.symbolSize,0);
  assert.equal(zero.large,false);
  const few = bubbleChart('Orders',[points[1],points[7],points[1]],options);
  assert.deepEqual(few.series.map(s=>s.data.length),[2,1]);
  assert.deepEqual(few.series.map(s => Array.isArray(s.symbolSize) ? Math.min(...s.symbolSize) : s.symbolSize),[many.series[0].symbolSize([0,0,2]),many.series[0].symbolSize([0,0,8])]);
});

test('raw samples support automatic bins, explicit bin counts and Tukey summaries', () => {
  assert.deepEqual(binSamples([1, 2, 3, 4], 2).map(b=>b.value), [2,2]);
  assert.equal(binSamples([9,9,9])[0].value,3);
  assert.equal(binSamples([1,2,3,4]).length,3);
  assert.equal(binSamples([Number.MAX_VALUE])[0].value,1);
  const {values, outliers} = summarizeBox('Orders',[1,2,3,4,100,NaN]);
  assert.deepEqual(values,[1,2,3,4,4]);
  assert.deepEqual(outliers,[100]);
  assert.deepEqual(summarizeBox('Sparse',[1,2],0).outliers,[1,2]);
});

test('batched histogram uses exact contiguous widths and retains the general renderer for richer intervals', () => {
  const run = bins => histogramChart('Count',bins,{batchBins:true}).series[0];
  const bins = [{lower:0,upper:2,value:-3},{lower:2,upper:4,value:7}];
  const result = run(bins);
  assert.equal(result.large,true);
  assert.deepEqual(result.data,[[0,2,-3,0,1],[2,4,7,0,3]]);
  for (const second of [{lower:2,upper:6,value:7},{lower:4,upper:6,value:7},{...bins[1],color:'red'}])
    assert.equal(run([bins[0],second]).type,'custom');
  assert.equal(run([{lower:1e16,upper:1e16+2,value:1},{lower:1e16+2,upper:1e16+4,value:2}]).type,'custom');
  assert.throws(()=>run([bins[0],{...bins[1], value:Infinity}]),RangeError);
});

test('individual bubbles preserve raw event values and named observations with progressive rendering', () => {
  const points = Array.from({length:3000},(_,i)=>({x:i,y:2,size:i+1,name:i===0?'First':undefined}));
  const [series] = bubbleChart('Orders',points).series;
  assert.ok(series.progressive > 0 && series.progressive < points.length);
  assert.deepEqual(series.data[0],{name:'First',value:[0,2,1]});
  assert.deepEqual(series.data[1],{name:undefined,value:[1,2,2]});
});

test('circle renderer retains size, point order and tooltip dimensions for continuous data', () => {
  const points = Array.from({length: 40}, (_,i) => ({x:i, y:1, size:i, name:String(i)}));
  const [series] = bubbleChart('Orders', points, {renderer:'circles', batchEqualSizes:true, maxSize:36, maxRadius:6}).series;
  assert.equal(series.type,'custom');
  assert.deepEqual(series.encode.tooltip,[0,1,2]);
  assert.deepEqual(series.data.map(row => row.name),points.map(point => point.name));
  const shape = size => series.renderItem({}, {value:i=>[7,8,size][i], coord:p=>p, visual:()=>'#123456'});
  assert.deepEqual(shape(9).shape, {cx:7,cy:8,r:3});
  assert.equal(shape(99).shape.r,6);
  assert.equal(shape(0).shape.r,0);
  assert.equal(shape(9).style.fill,'#123456');
  const [anonymous] = bubbleChart('Orders',[{x:7,y:8,size:9}],{renderer:'circles'}).series;
  assert.deepEqual(anonymous.data,[[7,8,9]]);
});

test('percent tooltip and smooth band keep the original values', () => {
  const { series } = categoryChart(['Mar'], [{ name: 'Online', values: [33] }, { name: 'In store', values: [26] }],
    { kind: 'area', stacking: 'percent', interpolation: 'smooth' });
  assert.equal(series[0].tooltip.valueFormatter(33, 0), '33 (' + (55.93).toLocaleString() + '%)');
  assert.ok(series.every(layer => layer.smooth && !layer.step));
  const band = rangeBandChart('Band', [{ x: 0, range: [1, 3] }], { interpolation: 'smooth' });
  assert.ok(band.series.every(layer => layer.smooth && layer.smoothMonotone === 'x'));
  assert.deepEqual(band.series[1].data[0], [0, 1, 3, 2]);
});
