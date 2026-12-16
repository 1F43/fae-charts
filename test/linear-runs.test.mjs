/** Checks that sampling preserves exact corners through clipping, eviction, and edits. */

import assert from 'node:assert/strict';
import test from 'node:test';
import { NumericSeriesBuffer, NumericSeriesIndex } from '@fae-suite/charts-core/data';

function check(index, snapshot, start, end) {
  index.update(snapshot);
  const vertices = index.linearVertices(start,end,100);
  assert.ok(vertices && vertices.length < 30);
  assert.equal(vertices[0],start);
  assert.equal(vertices.at(-1),end-1);
  const {xValues:x,yValues:y} = snapshot;
  for (let k=1;k<vertices.length;k++) {
    const a=vertices[k-1], b=vertices[k];
    assert.ok(b>a);
    for (let i=a+1;i<b;i++) {
      assert.equal((x[i]-x[a])*(y[b]-y[a]),(y[i]-y[a])*(x[b]-x[a]));
    }
  }
}

test('straight sections keep exact corners across clipped blocks, evictions and edits', () => {
  const buffer = new NumericSeriesBuffer(420);
  const index = new NumericSeriesIndex();
  const x = Array.from({length:420},(_,i)=>i);
  buffer.appendMany(x,x.map(i=>i%57));
  check(index,buffer.getSnapshot(),13,410);
  for (let i=420;i<465;i++) {
    buffer.append(i,i%57);
    check(index,buffer.getSnapshot(),17,403);
  }
  buffer.updateRange(128,[44,43,42]);
  check(index,buffer.getSnapshot(),17,403);
  assert.equal(index.linearVertices(17,403,2),null);
  buffer.dispose();
  index.dispose();
  assert.equal(index.linearVertices(0,10,10),null);
});

test('irregular lines and gaps use the ordinary sample selection', () => {
  const index=new NumericSeriesIndex();
  const xValues=Float64Array.from({length:310},(_,i)=>i);
  for(const yValues of [Float64Array.from(xValues,i=>Math.sin(i)), Float64Array.from(xValues,i=>i===42?NaN:i)]) {
    index.update({xValues,yValues,ownership:'borrow'});
    assert.equal(index.linearVertices(0,xValues.length,90),null);
  }
  assert.throws(()=>index.linearVertices(2,1,4),RangeError);
});
