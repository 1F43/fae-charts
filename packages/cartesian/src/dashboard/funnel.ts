/** Defines funnel fields for order, orientation, and gap. */

import { dashboardValue } from './format.js';
import { presentationOf, percentage } from '@fae-suite/charts-core';
import type { DashboardOptions } from './mount.js';

export interface FunnelStage { name: string; value: number; color?: string }
export interface FunnelOptions {
  order?: 'input' | 'ascending' | 'descending';
  orientation?: 'vertical' | 'horizontal';
  gap?: number;
  showLabels?: boolean;
}

export function funnelChart(name: string, stages: readonly FunnelStage[], options: FunnelOptions = {}): DashboardOptions {
  const { order = 'input', orientation = 'vertical', gap, showLabels = true } = options;
  if (gap !== undefined && (!Number.isFinite(gap) || gap < 0)) throw new RangeError('Stage gap must be nonnegative.');
  const names = new Set<string>();
  let max = 0;
  for (const stage of stages) {
    if (!stage.name || names.has(stage.name) || !Number.isFinite(stage.value) || stage.value < 0)
      throw new RangeError('Funnel stages need distinct names and finite, nonnegative values.');
    names.add(stage.name);
    max = Math.max(max, stage.value);
  }
  return theme => {
    const p = presentationOf(theme.metrics);
    return {
      aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
      series: [{ type: 'funnel', ...{ markRadius: theme.markRadius }, name, orient: orientation, sort: order === 'input' ? 'none' : order,
        min: 0, max: max || 1,
        left: percentage(p.flowInset), right: percentage(showLabels && orientation === 'vertical' ? p.funnelLabelSpace : p.flowInset),
        top: percentage(showLabels && orientation === 'horizontal' ? p.funnelTopSpace : p.flowBlockInset), bottom: percentage(p.flowBlockInset), gap: gap ?? theme.metrics?.axisLabelGap,
        label: { show: showLabels, position: orientation === 'horizontal' ? 'top' : 'right', formatter: item => item.name + '\n' + dashboardValue(item.value),
          color: theme.text, lineHeight: theme.fontSize * p.labelLineHeight },
        labelLine: { show: showLabels, length: theme.fontSize + (theme.metrics?.axisLabelGap ?? 0), lineStyle: { color: theme.muted } },
        labelLayout: { hideOverlap: true },
        itemStyle: { opacity: p.symbolOpacity, borderColor: theme.background, borderWidth: theme.metrics?.markStrokeWidth },
        emphasis: { itemStyle: { opacity: p.symbolHoverOpacity } },
        data: stages.map(({ name, value, color }) => ({ name, value,
          ...(color && { itemStyle: { color: theme.resolveColor?.(color) ?? color } }),
        })),
      }],
    };
  };
}
