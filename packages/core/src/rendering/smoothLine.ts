/** Interpolates series points so line renderers can draw smooth segments. */

type Point = { x: number; y: number };

function slope(a: Point, b: Point) {
  return a.x === b.x ? 0 : (b.y - a.y) / (b.x - a.x);
}

function tangent(left: number, right: number) {
  return left * right > 0 ? 2 / (1 / left + 1 / right) : 0;
}

// Monotone Hermite interpolation keeps every span within its two measured values.
export function smoothLine(points: Point[], parametric = false): Point[] {
  if (points.length < 3) return points;
  const path = [points[0]!];
  const gradientOf = (a: Point, b: Point) => parametric ? b.y - a.y : slope(a, b);
  let gradient = gradientOf(points[0]!, points[1]!);
  let start = gradient;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, next = points[i + 1];
    const following = next ? gradientOf(b, next) : gradient;
    const end = tangent(gradient, following);
    const dx = b.x - a.x, dy = b.y - a.y;
    const previous = points[i - 2];
    const x0 = parametric && previous ? tangent(a.x - previous.x, dx) : dx;
    const x1 = parametric && next ? tangent(dx, next.x - b.x) : dx;
    const y0 = parametric ? start : start * dx, y1 = parametric ? end : end * dx;
    const bend = Math.max(Math.abs(y0 - dy), Math.abs(y1 - dy), Math.abs(x0 - dx), Math.abs(x1 - dx));
    const span = parametric ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.abs(dx);
    const steps = Math.min(64, Math.ceil(span), Math.ceil(Math.sqrt(3 * bend)));
    for (let j = 1; j < steps; j++) {
      const t = j / steps;
      const w = t * t * (3 - 2 * t), u = t * (1 - t);
      const y = a.y + w * dy + u * ((1 - t) * y0 - t * y1);
      const x = parametric ? a.x + w * dx + u * ((1 - t) * x0 - t * x1) : a.x + t * dx;
      path.push({ x, y });
    }
    path.push(b);
    start = end;
    gradient = following;
  }
  return path;
}

export type LineInterpolation = 'linear' | 'smooth' | 'step-before' | 'step-after' | 'step-middle';
export const defaultLineInterpolation: LineInterpolation = 'smooth';

export function interpolateLine(points: Point[], mode: LineInterpolation = defaultLineInterpolation): Point[] {
  if (mode === 'smooth') return smoothLine(points);
  if (mode === 'linear' || points.length < 2) return points;
  const path = [points[0]!];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const x = mode === 'step-before' ? a.x : mode === 'step-after' ? b.x : (a.x + b.x) / 2;
    if (x !== a.x) path.push({ x, y: a.y });
    if (x !== b.x) path.push({ x, y: b.y });
    path.push(b);
  }
  return path;
}
