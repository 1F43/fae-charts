/** Provides first for linear run cache. */

type Block = { start: number; end: number };

export class LinearRunCache {
  private readonly corners = new WeakMap<Block, number[] | null>();

  select(blocks: ReadonlyMap<number, Block>, blockSize: number, offset: number, x: Float64Array,
    y: Float64Array, start: number, end: number, limit: number): number[] | null {
    const from = offset + Math.max(0, start);
    const to = offset + Math.min(x.length, end);
    if (to - from < 2 || limit < 2) return null;
    const first = Math.floor(from / blockSize), last = Math.floor((to - 1) / blockSize);
    const middle = blocks.get(Math.floor((first + last) / 2));
    if (!middle || !this.forBlock(middle, offset, x, y)) return null;
    const result = [from - offset];
    for (let key = first; key <= last; key++) {
      const block = blocks.get(key);
      const indices = block && this.forBlock(block, offset, x, y);
      if (!indices) return null;
      for (const index of indices) {
        if (index > from && index < to - 1) result.push(index - offset);
      }
      if (result.length >= limit) return null;
    }
    result.push(to - 1 - offset);
    return result;
  }

  private forBlock(block: Block, offset: number, x: Float64Array, y: Float64Array): number[] | null {
    let indices = this.corners.get(block);
    if (indices === undefined) {
      indices = findCorners(block, offset, x, y);
      this.corners.set(block, indices);
    }
    return indices;
  }
}

function findCorners(block: Block, offset: number, x: Float64Array, y: Float64Array): number[] | null {
  const start = block.start - offset, end = block.end - offset;
  if (!Number.isFinite(y[start])) return null;
  const indices = [block.start];
  let lastX = x[start]!, lastY = y[start]!, lastDx = NaN, lastDy = NaN;
  for (let i = start + 1; i < end; i++) {
    const nextX = x[i]!, nextY = y[i]!;
    const dx = nextX - lastX, dy = nextY - lastY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
    if (i > start + 1 && (dx !== lastDx || dy !== lastDy)) {
      indices.push(i + offset - 1);
      if (indices.length > (end - start) / 2) return null;
    }
    lastX = nextX;
    lastY = nextY;
    lastDx = dx;
    lastDy = dy;
  }
  if (end - start > 1) indices.push(block.end - 1);
  return indices;
}
