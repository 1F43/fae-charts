/** Defines sankey fields for orientation, align, and node gap. */

import { flowLevels } from './flowLevels.js';
import { presentationOf, percentage } from '@fae-suite/charts-core';
import type { DashboardOptions } from './mount.js';

export interface SankeyNode { name: string; color?: string }
export interface SankeyLink { source: string; target: string; value: number }
export interface SankeyOptions {
  orientation?: 'horizontal' | 'vertical';
  align?: 'left' | 'right' | 'justify';
  nodeGap?: number;
  showLabels?: boolean;
  roam?: boolean;
}

export function sankeyChart(name: string, nodes: readonly SankeyNode[], links: readonly SankeyLink[], options: SankeyOptions = {}): DashboardOptions {
  const { orientation = 'horizontal', align = 'justify', nodeGap, showLabels = true, roam = true } = options;
  if (nodeGap !== undefined && (!Number.isFinite(nodeGap) || nodeGap < 0)) throw new RangeError('Node gap must be nonnegative.');
  const { depths, endLabelLength } = flowLevels(nodes,links,align);
  return theme => {
    const p = presentationOf(theme.metrics);
    return {
      aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
      series: [{ type: 'sankey', name, links: links.map(link => ({ ...link })), orient: orientation, nodeAlign: align,
        nodeGap: nodeGap ?? p.sankeyNodeGap, roam, draggable: true,
        nodeWidth: p.sankeyNodeWidth, left: percentage(p.flowInset),
        right: showLabels && orientation === 'horizontal'
          ? endLabelLength * theme.fontSize * p.flowLabelWidthRatio + 2 * p.labelGap
          : percentage(p.flowInset),
        top: percentage(p.flowBlockInset), bottom: percentage(p.flowBlockInset),
        label: { show: showLabels, color: theme.text, fontSize: theme.fontSize, position: orientation === 'vertical' ? 'inside' : 'right' },
        labelLayout: { hideOverlap: true, moveOverlap: 'shiftX' },
        lineStyle: { color: 'gradient', opacity: p.flowOpacity }, emphasis: { focus: 'adjacency', lineStyle: { opacity: p.flowHoverOpacity } },
        data: nodes.map(({ name, color }, i) => ({ name, depth: depths.get(name),
          itemStyle: { color: color ? theme.resolveColor?.(color) ?? color : theme.palette[i % theme.palette.length] ?? theme.accent,
            borderRadius: theme.markRadius },
        })),
      }],
    };
  };
}
