/** Defines hierarchy fields for item style, ARIA, and series. */

import { presentationOf, percentage } from '@fae-suite/charts-core';
import type { DashboardOptions } from './mount.js';
import type { DashboardStyle } from './style.js';

export interface HierarchyNode { name: string; value?: number; color?: string; children?: readonly HierarchyNode[] }
export interface TreemapOptions { gap?: number; showLabels?: boolean; drillDown?: boolean; visibleDepth?: number }
export interface SunburstOptions { innerRadius?: number; showLabels?: boolean; drillDown?: boolean; clockwise?: boolean }

function hierarchy(nodes: readonly HierarchyNode[], parents = new Set<HierarchyNode>()): HierarchyNode[] {
  const names = new Set<string>();
  return nodes.map(node => {
    if (!node.name || names.has(node.name) || parents.has(node)) throw new RangeError('Use a tree with distinct sibling names.');
    names.add(node.name);
    parents.add(node);
    const children = node.children?.length ? hierarchy(node.children, parents) : undefined;
    parents.delete(node);
    const sum = children?.reduce((total, child) => total + child.value!, 0) ?? 0;
    const value = node.value ?? (children ? sum : NaN);
    if (!Number.isFinite(value) || value < sum) throw new RangeError('Supply nonnegative leaf values and parent values at least as large as their children.');
    return { name: node.name, value, color: node.color, children };
  });
}

interface HierarchyItem {
  name: string; value: number; children?: HierarchyItem[];
  itemStyle: { color?: string; borderRadius?: number };
}

function themeNodes(nodes: readonly HierarchyNode[], theme: DashboardStyle, parent?: string): HierarchyItem[] {
  const p = presentationOf(theme.metrics);
  return nodes.map(({ name, value, children, color }, i) => {
    const tone = color ?? parent ?? theme.palette[i % theme.palette.length] ?? theme.accent;
    const fill = color ?? `color-mix(in srgb, ${tone} ${percentage(parent ? p.hierarchyChildFill : p.hierarchyFill)}, ${theme.background})`;
    return { name, value: value!,
      itemStyle: { color: theme.resolveColor?.(fill) ?? tone, borderRadius: theme.markRadius },
      ...(children && { children: themeNodes(children, theme, tone) }),
    };
  });
}

export function treemapChart(name: string, nodes: readonly HierarchyNode[], options: TreemapOptions = {}): DashboardOptions {
  const tree = hierarchy(nodes);
  const { gap, showLabels = true, drillDown = true, visibleDepth } = options;
  if (gap !== undefined && (!Number.isFinite(gap) || gap < 0)) throw new RangeError('Tile gap must be nonnegative.');
  if (visibleDepth !== undefined && (!Number.isInteger(visibleDepth) || visibleDepth < 1)) throw new RangeError('Visible depth must be a positive integer.');
  return theme => {
    const p = presentationOf(theme.metrics);
    return {
      aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
      series: [{ type: 'treemap', name, data: themeNodes(tree, theme), roam: drillDown, nodeClick: drillDown ? 'zoomToNode' : false,
        leafDepth: visibleDepth, top: percentage(p.treemapInset), left: percentage(p.treemapInset), right: percentage(p.treemapInset),
        bottom: percentage(drillDown ? p.treemapBreadcrumbSpace : p.treemapInset),
        label: { show: showLabels, color: theme.text, overflow: 'truncate' },
        upperLabel: { show: showLabels, color: theme.text, padding: [0, theme.metrics?.axisLabelGap ?? 0], overflow: 'truncate' },
        itemStyle: { gapWidth: gap ?? theme.metrics?.axisLabelGap, borderColor: theme.background, borderWidth: theme.metrics?.markStrokeWidth },
        breadcrumb: { show: drillDown, itemStyle: { color: theme.surface, borderColor: theme.border, textStyle: { color: theme.text } } },
      }],
    };
  };
}

export function sunburstChart(name: string, nodes: readonly HierarchyNode[], options: SunburstOptions = {}): DashboardOptions {
  const tree = hierarchy(nodes);
  const { innerRadius, showLabels = true, drillDown = true, clockwise = true } = options;
  if (innerRadius !== undefined && (!Number.isFinite(innerRadius) || innerRadius < 0 || innerRadius >= 80)) throw new RangeError('Inner radius must be from 0 to less than 80 percent.');
  return theme => {
    const p = presentationOf(theme.metrics);
    return {
      aria: { enabled: true }, tooltip: { trigger: 'item', confine: true },
      series: [{ type: 'sunburst', name, data: themeNodes(tree, theme), radius: [percentage(Math.min(p.sunburstRadius, innerRadius === undefined ? p.sunburstOpening : innerRadius / 100)), percentage(p.sunburstRadius)],
        nodeClick: drillDown ? 'rootToNode' : false, clockwise,
        label: { show: showLabels, rotate: 'tangential', color: theme.text, minAngle: p.sunburstLabelAngle },
        labelLayout: { hideOverlap: true },
        itemStyle: { borderWidth: theme.metrics?.markStrokeWidth, borderColor: theme.background, borderRadius: theme.markRadius },
        emphasis: { focus: 'ancestor' },
      }],
    };
  };
}
