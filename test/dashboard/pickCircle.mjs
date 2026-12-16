/** Supplies measure small bubbles for tests that share this fixture. */

import { bubbleChart, createDashboardChart } from '@fae-suite/charts-cartesian/dashboard';

export async function pickCircle() {
  const points = Array.from({length: 10000}, (_, i) => ({
    x: i % 100, y: Math.floor(i / 100), size: 1 + i % 23,
  }));
  points[9999] = {name: 'Selected observation', x: 113, y: 113, size: 25};
  const host = document.createElement('div');
  host.style.cssText = 'width:680px;height:360px';
  document.body.prepend(host);
  const option = bubbleChart('Observations', points, {renderer:'circles', maxRadius: 6});
  const chart = createDashboardChart(host, {...option, animation:false}, {autoResize:false, reader:{label:'Observations'}});
  const selected = [];
  chart.instance.on('click', ({name, dataIndex, value}) => selected.push({name, dataIndex, value}));
  await new Promise(resolve => chart.instance.on('finished', resolve));
  const [x,y] = chart.instance.convertToPixel({gridIndex:0}, [113,113]);
  const bounds = host.getBoundingClientRect();
  return { x: x + bounds.left, y: y + bounds.top, selected,
    dispose() {
      chart.setOptions({...option, animation:false}, {notMerge:false});
      chart.dispose();
      host.remove();
    } };
}

export function measureSmallBubbles() {
  const host = document.createElement('div');
  host.style.cssText = 'width:320px;height:200px';
  document.body.prepend(host);
  const points = [0,4,16].map((size, index) => ({x:1+index, y:1, size}));
  const option = bubbleChart('Size',points,{batchEqualSizes:true, maxSize:16, maxRadius:3, color:'#ff0000'});
  const chart = createDashboardChart(host,{...option, animation:false, backgroundColor:'#fff',
    xAxis:{type:'value',min:0,max:4}, yAxis:{type:'value',min:0,max:2}}, {init:{devicePixelRatio:4}});
  try {
    const canvas = chart.instance.renderToCanvas({pixelRatio:4});
    const context = canvas.getContext('2d');
    return points.map(({x,y}) => {
      const center = chart.instance.convertToPixel({gridIndex:0},[x,y]).map(v=>Math.round(v*4));
      const data = context.getImageData(center[0]-16,center[1]-16,32,32).data;
      let ink=0, minX=32, maxX=-1, minY=32, maxY=-1;
      for (let j=0; j<32*32; j++) {
        if (data[4*j] - data[4*j+1] < 80) continue;
        const x=j%32, y=Math.floor(j/32);
        ink++; minX=Math.min(minX,x); maxX=Math.max(maxX,x); minY=Math.min(minY,y); maxY=Math.max(maxY,y);
      }
      return {ink,width:Math.max(0,maxX-minX+1),height:Math.max(0,maxY-minY+1)};
    });
  } finally { chart.dispose(); host.remove(); }
}
