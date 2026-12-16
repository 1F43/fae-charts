/** Groups nodes into flow levels so the renderer can position connected columns. */

import type { SankeyLink, SankeyNode, SankeyOptions } from './sankey.js';

export function flowLevels(nodes: readonly SankeyNode[], links: readonly SankeyLink[], align: SankeyOptions['align']) {
  const names = new Set(nodes.map(node => node.name));
  if (names.size !== nodes.length || names.has('')) throw new RangeError('Flow nodes need distinct names.');
  const incoming = new Map(nodes.map(node => [node.name, 0]));
  const outgoing = new Map<string, string[]>();
  for (const { source, target, value } of links) {
    if (!names.has(source) || !names.has(target) || !Number.isFinite(value) || value <= 0)
      throw new RangeError('Links must connect known nodes with a positive finite value.');
    incoming.set(target, incoming.get(target)! + 1);
    const neighbors = outgoing.get(source) ?? [];
    neighbors.push(target);
    outgoing.set(source, neighbors);
  }
  const depths = new Map(nodes.map(node => [node.name, 0]));
  let last = 0;
  const queue = nodes.filter(node => incoming.get(node.name) === 0).map(node => node.name);
  for (let index = 0; index < queue.length; index++) for (const target of outgoing.get(queue[index]!) ?? []) {
    const depth = Math.max(depths.get(target)!, depths.get(queue[index]!)! + 1);
    depths.set(target,depth);
    last = Math.max(last,depth);
    const count = incoming.get(target)! - 1;
    incoming.set(target, count);
    if (!count) queue.push(target);
  }
  if (queue.length !== nodes.length) throw new RangeError('Flows must be acyclic.');
  for (const id of queue.reverse()) {
    const next = outgoing.get(id);
    if (align === 'right') depths.set(id, next?.reduce((n,key) => Math.min(n, depths.get(key)!-1), last) ?? last);
    else if (align === 'justify' && !next) depths.set(id,last);
  }
  const endLabelLength = nodes.reduce((max, node) =>
    outgoing.has(node.name) ? max : Math.max(max, Array.from(node.name).length), 0);
  return { depths, endLabelLength };
}
