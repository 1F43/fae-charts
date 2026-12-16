/** Calculates bin or sample boundaries from adjacent coordinates. */

export function sampleEdges(values: readonly number[], requested?: number): number[] {
  const count = requested ?? Math.max(1, Math.ceil(Math.log2(values.length || 1)) + 1);
  if (!Number.isSafeInteger(count) || count < 1 || count > 65536) throw new RangeError('Choose between 1 and 65,536 bins.');
  let min = Infinity, max = -Infinity;
  for (const value of values) { min = Math.min(value, min); max = Math.max(value, max); }
  if (!values.length) return [0, 1];
  if (min === max) {
    const delta = Math.max(0.5, Math.abs(min) * 0.005);
    return [Math.max(-Number.MAX_VALUE, min - delta), Math.min(Number.MAX_VALUE, max + delta)];
  }
  const edges = [min];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const edge = min * (1 - t) + max * t;
    if (edge > edges[edges.length - 1]! && edge < max) edges.push(edge);
  }
  edges.push(max);
  return edges;
}
