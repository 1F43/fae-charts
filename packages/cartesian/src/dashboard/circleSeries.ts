/** Creates circular chart marks from series values and their data coordinates. */

import { presentationOf, type ChartMetrics, type ChartPresentation } from '@fae-suite/charts-core';
import type { CustomSeriesOption } from './model.js';

export function circleSeries(name: string, data: { name?: string; value: number[] }[],
  diameter: (size: number, p: ChartPresentation) => number, color?: string): CustomSeriesOption {
  const named = data.some(point => point.name !== undefined);
  return {
    name, type: 'custom', clip: true, progressive: named ? 1600 : 2000,
    data: named ? data : data.map(point => point.value),
    dimensions: ['X', 'Y', 'Size'], encode: { x: 0, y: 1, tooltip: [0, 1, 2] },
    itemStyle: { color }, itemPayload: { markAxis: 'point' },
    renderItem(_params, api) {
      const p = presentationOf(_params.itemPayload?.markMetrics as ChartMetrics | undefined);
      const [cx, cy] = api.coord([api.value(0), api.value(1)]);
      return { type: 'circle', focus: 'self', shape: { cx: cx!, cy: cy!, r: diameter(Number(api.value(2)), p) / 2 },
        style: { fill: api.visual('color') as string, opacity: p.symbolOpacity },
        emphasis: { style: { opacity: p.symbolHoverOpacity } } };
    },
  };
}
