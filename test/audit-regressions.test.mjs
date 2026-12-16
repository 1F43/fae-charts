/** Checks rendering regressions such as bar baselines on entirely negative axes. */

import assert from 'node:assert/strict';
import test from 'node:test';
import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import { NumericSeriesBuffer, NumericScale, formatChartValue, formatNumericTick, numericTickFormatter } from '@fae-suite/charts-core';

function render(model) {
  const paths = [], bars = [], labels = [];
  const drawing = new Proxy({ measureText: () => 20, drawPath: path => paths.push(path),
    drawText: (text, x, y, style) => labels.push({text,x,y,align:style.align}),
    drawRoundedRect: (_x, y, _w, height) => bars.push([y, height]) }, { get: (obj, key) => obj[key] ?? (() => {}) });
  model.renderBase(drawing, 100, 80);
  return { paths, bars, labels };
}
const points = pairs => pairs.map(([x,y]) => ({ x, y }));
const series = (name, pairs) => ({ id: name, name, color: '#458abc', data: points(pairs) });

test('bars on a wholly negative clipped axis start at the visible edge nearest zero', () => {
  const model = new CartesianChartModel({ showAxes: false, xAxis: { min: 0, max: 4 }, yAxis: { min: -10, max: -2 },
    series: [{ ...series('Loss', [[1,-9],[3,-3]]), type: 'bar' }] });
  assert.deepEqual(render(model).bars, [[0,70],[0,10]]);
});

test('the reader identifies an asynchronous observation with its own timestamp', () => {
  const model = new CartesianChartModel({ showAxes: false, xAxis: { min: 0, max: 100, format: x => x + 's' },
    series: [series('Fast', [[0,1],[100,2]]), series('Sparse', [[90,3]])] });
  render(model);
  assert.equal(model.readDataCursor('first'), '0s, Fast 1, Sparse (90s) 3');
});

test('a selected timestamp follows corrections and clears on eviction', () => {
  const model = new CartesianChartModel({ showAxes: false, xAxis: { min: 0, max: 5 }, series: [series('Price',[])] });
  const data = new NumericSeriesBuffer(2);
  data.append(1, 4);
  model.bindNumericSeries('Price', data);
  render(model);
  assert.ok(model.setDataCursorAt(1));
  data.append(2, 6);
  render(model);
  assert.equal(model.getTooltipDatumSnapshot().key, 1);
  data.append(3, 8);
  render(model);
  assert.equal(model.getTooltipDatumSnapshot(), null);
});

test('ticks stay distinct, ordered and in range at awkward zoom levels', () => {
  for (const [type,min,max] of [['log',3,4], ['linear',1e16,1e16+2], ['linear',100.1,100.6], ['log',1e307,Number.MAX_VALUE]]) {
    const ticks = new NumericScale(type, { min, max }).ticks(8);
    assert.ok(ticks.length >= 2 && ticks.every((v,i) => Number.isFinite(v) && v >= min && v <= max && (!i || v > ticks[i-1])));
    const labels = ticks.map(numericTickFormatter(ticks, 'de-DE'));
    assert.equal(new Set(labels).size, ticks.length);
  }
});

test('default chart labels keep at most two decimal places at close zoom levels', () => {
  assert.equal(formatNumericTick(0.123456, 'en'), '0.12');
  assert.equal(formatChartValue(0.123456, 'de'), '0,12');
  assert.equal(formatChartValue(0.00123456, 'en'), '1.23E-3');
  const ticks = [1.123456, 1.124567];
  assert.deepEqual(ticks.map(numericTickFormatter(ticks, 'en')), ['1.12', '1.12']);
});

test('chart precision reaches numeric axes and tooltip values', () => {
  const options = {
    maxDecimalPlaces: 4,
    xAxis: { min: 0, max: 2 },
    yAxis: { min: 0.1234, max: 0.1238 },
    series: [series('Reading', [[1, 0.123456]])],
  };
  const model = new CartesianChartModel(options);
  const getTooltipValue = () => {
    model.setDataCursorAt(1);
    return model.getDefaultTooltipContent({ datum: model.getTooltipDatumSnapshot() }, {}).rows[0].value;
  };
  assert.ok(render(model).labels.some(label => /^0\.123\d$/.test(label.text)));
  assert.equal(getTooltipValue(), '0.1235');
  model.setOptions({ ...options, maxDecimalPlaces: 0 });
  render(model);
  assert.equal(getTooltipValue(), '0');
  model.setOptions({ ...options, maxDecimalPlaces: 0, yAxis: { ...options.yAxis, format: val => val.toFixed(3) + ' V' } });
  render(model);
  assert.equal(getTooltipValue(), '0.123 V');
});

test('step lines make a vertical transition at the requested end or midpoint', () => {
  for (const [interpolation, expected] of [['step-before',0], ['step-middle',50], ['step-after',100]]) {
    const model = new CartesianChartModel({ showAxes: false, xAxis: {min: 0,max: 2}, yAxis: {min:0,max:2},
      series: [{ ...series('Steps', [[0,0],[2,2]]), interpolation }] });
    const path = render(model).paths[0];
    assert.ok(path.some((p,i) => i && p.x === expected && path[i-1].x === expected && p.y !== path[i-1].y));
  }
});

test('dense left and right axes keep adjacent numeric labels apart', () => {
  const axis = {min:0,max:20,targetTickCount:20};
  const model = new CartesianChartModel({yAxis:axis,yAxisRight:axis,series:[
    series('Left',[[0,1],[1,2]]), {...series('Right',[[0,1],[1,2]]),yAxis:'right'},
  ]});
  const {labels} = render(model);
  for (const align of ['left','right']) {
    const heights = labels.filter(l=>l.align===align && /^\d+$/.test(l.text)).map(l=>l.y);
    assert.ok(heights.length >= 2);
    assert.ok(heights.every((h,i)=>!i || heights[i-1]-h >= 10));
  }
});

test('bound updates invalidate geometry for independent series when their shared axis expands', () => {
  const model = new CartesianChartModel({ showAxes:false, series:[
    series('Live', []), series('Reference', [[0,1],[1,2]]),
  ] });
  const live = new NumericSeriesBuffer(4);
  live.append(0,0);
  live.append(1,2);
  model.bindNumericSeries('Live',live);
  const collect = () => {
    const paths = [];
    const ctx = new Proxy({measureText:()=>10, drawPath:(vertices,style)=>paths.push({vertices,key:style.geometryKey})},
      {get:(object,key)=>object[key] ?? (()=>{})});
    model.renderBase(ctx,200,100);
    return paths.find(p=>p.key?.startsWith('cartesian:Reference:line:'));
  };
  const before = collect();
  live.append(2,25);
  live.append(3,50);
  const after = collect();
  assert.notEqual(before.key,after.key);
  assert.notDeepEqual(before.vertices,after.vertices);
  assert.deepEqual(collect(),after);
});

test('smooth lines stay within each span and preserve sample hit targets', () => {
  const model = new CartesianChartModel({ showAxes: false, xAxis: { min: 0, max: 2 }, yAxis: { min: 0, max: 4 },
    series: [series('Curve', [[0,0],[1,4],[2,2]]), series('Low', [[0,1],[1,1],[2,1]])] });
  const path = render(model).paths[0];
  assert.ok(path.length > 3);
  assert.ok(path.some(p => p.x === 50 && p.y === 0));
  assert.ok(path.every(p => p.y >= 0 && p.y <= (p.x > 50 ? 40 : 80)));
  model.setPointer(49, 61);
  assert.deepEqual(model.getTooltipDatumSnapshot().anchor, { x: 50, y: 60 });
  model.setPointer(51, 2);
  assert.deepEqual(model.getTooltipDatumSnapshot().anchor, { x: 50, y: 0 });
});
