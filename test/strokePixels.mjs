/** Samples rendered pixels to verify chart stroke output in a browser. */

import assert from 'node:assert/strict';

export async function checkStrokePixels(page) {
  const results = await page.evaluate(async () => {
    const { Canvas2DRenderContext } = await import('@fae-suite/charts-cartesian');
    const { GpuStrokes } = await import('/core/canvas/GpuStrokes.js');
    const { segmentsPerRow } = await import('/core/canvas/strokeShaders.js');
    const ordinary = GpuStrokes.prototype.draw;
    const getContext = HTMLCanvasElement.prototype.getContext;
    let accelerated = 0;
    GpuStrokes.prototype.draw = function (...args) {
      const drawn = ordinary.apply(this, args);
      if (drawn) accelerated++;
      return drawn;
    };
    const colors = ['#76357e','#ad3541','#308579','#7b6100','#595e98','#45852b','#57a0bb','#c74d13'];
    function render(mode, batch, width, padding = 0) {
      const canvas = document.createElement('canvas');
      const surface = new Canvas2DRenderContext();
      surface.attachCanvas(canvas);
      try {
        surface.render(width, 90, ctx => {
          ctx.clear('#ffffff');
          ctx.save();
          ctx.clipRect(8,8,width-16,74);
          function draw() {
            if (padding) {
              const clipped = Array.from({ length: padding + 1 }, (_, i) => ({ x: -10, y: i % 90 }));
              ctx.drawPath(clipped, { strokeColor: colors[0], strokeWidth: 4, cap: 'round', join: 'round' });
            }
            colors.forEach((color, i) => {
              const nodes = [{x:2,y:18+i*7}, {x:width/2,y:44}, {x:width-2,y:67-i*7}];
              const path = [];
              for (let j=0; j<2; j++) {
                for (let k=0; k<8; k++) {
                  const t=k/8;
                  path.push({x:nodes[j].x*(1-t)+nodes[j+1].x*t, y:nodes[j].y*(1-t)+nodes[j+1].y*t});
                }
              }
              path.push(nodes[2]);
              ctx.drawPath(path, {
                strokeColor:mode === 'alpha' ? color + '88' : mode === 'shared-color' ? colors[0] : color, strokeWidth:4, cap:'round', join:'round',
                ...(mode === 'dashed' && {dash:[2,3]}),
              });
            });
          }
          if (batch) ctx.batchLineStrokes(draw);
          else draw();
          ctx.restore();
        });
        return canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
      } finally { surface.dispose(); }
    }
    try {
      let shared;
      try { shared = GpuStrokes.acquire(document); } catch {}
      if (shared) {
        const second = GpuStrokes.acquire(document);
        try {
          if (second !== shared) throw Error('Charts did not share the graphics surface');
          const reference = render('solid', true, 96);
          for (const padding of [segmentsPerRow - 1, 2 * segmentsPerRow, 0]) {
            const result = render('solid', true, 96, padding);
            if (result.data.some((value, i) => value !== reference.data[i]))
              throw Error('Changing the number of clipped segments changed visible strokes.');
          }
          render('solid',true,144);
        } finally { shared.release(); second.release(); }
      }
      return ['solid','alpha','dashed','fallback','unavailable','shared-color'].map(mode => {
        if (mode === 'fallback') GpuStrokes.prototype.draw = () => false;
        if (mode === 'unavailable') {
          GpuStrokes.prototype.draw = ordinary;
          HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
            return kind === 'webgl2' ? null : getContext.call(this,kind,...args);
          };
        }
        const used = accelerated, width = 120;
        const reference = render(mode,false,width);
        const result = render(mode,true,width);
        const {data, height} = result;
        let different = 0, missed = 0, ink = 0;
        for (let i = 0; i < data.length; i += 4) {
          const distance = Math.max(...[0,1,2].map(j => Math.abs(data[i+j]-reference.data[i+j])));
          if (distance > 18) different++;
          if (Math.min(...reference.data.slice(i,i+3)) < 100) {
            ink++;
            if (Math.min(...data.slice(i,i+3)) > 210) missed++;
          }
        }
        const scale = result.width / width;
        const center = (Math.floor(44*scale)*result.width + Math.floor(width/2*scale))*4;
        return {mode, accelerated: accelerated-used, different, missed, ink, total: result.width*height,
          center: [...data.slice(center,center+3)], reference: [...reference.data.slice(center,center+3)]};
      });
    } finally { GpuStrokes.prototype.draw = ordinary; HTMLCanvasElement.prototype.getContext = getContext; }
  });
  for (const sample of results) {
    assert.ok(sample.ink > 100, JSON.stringify(sample));
    assert.ok(sample.missed < sample.ink * 0.01, JSON.stringify(sample));
    assert.ok(sample.different < (sample.accelerated || sample.mode === 'shared-color' ? sample.total * 0.07 : 1), JSON.stringify(sample));
    assert.deepEqual(sample.center, sample.reference);
    if (sample.mode !== 'solid') assert.equal(sample.accelerated, 0);
  }
  console.error(page.context().browser().browserType().name(), 'stroke pixel checks', JSON.stringify(results));
}
