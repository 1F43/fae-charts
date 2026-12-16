/** Indexes series points for nearest-point lookup during hover and selection. */

const cellSize = 32;

export class PointIndex {
  private readonly cells = new Map<number, Map<number, number[]>>();
  private radius = 0;

  add(index: number, x: number, y: number, radius: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const col = Math.floor(x / cellSize), row = Math.floor(y / cellSize);
    let column = this.cells.get(col);
    if (!column) this.cells.set(col, column = new Map());
    let bucket = column.get(row);
    if (!bucket) column.set(row, bucket = []);
    bucket.push(index);
    this.radius = Math.max(this.radius, radius);
  }

  nearby(x: number, y: number, tolerance = 0): number[] | undefined {
    const radius = Math.max(tolerance, this.radius);
    if (radius > cellSize * 4 || !Number.isFinite(x + y + radius)) return;
    const first = Math.floor((x-radius)/cellSize), last = Math.floor((x+radius)/cellSize);
    const top = Math.floor((y-radius)/cellSize), bottom = Math.floor((y+radius)/cellSize);
    if (![first,last,top,bottom].every(Number.isSafeInteger)) return;
    const result: number[] = [];
    for (let col = first; col <= last; col++) {
      const column = this.cells.get(col);
      if (!column) continue;
      for (let row = top; row <= bottom; row++) {
        const bucket = column.get(row);
        if (bucket) for (const index of bucket) result.push(index);
      }
    }
    return result;
  }
}
