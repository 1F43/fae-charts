/** Builds a closed polygon path with rounded corners for drawing tools. */

import type { ChartPoint } from '../interaction/interactionTools.js';

export function roundedPolygon(corners: ChartPoint[], radius: number): ChartPoint[] {
  if (!radius) return corners;
  const path: ChartPoint[] = [];
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i]!;
    const inset = (q: ChartPoint) => {
      const dx = q.x - p.x, dy = q.y - p.y;
      const t = Math.min(0.25, radius / (Math.hypot(dx, dy) || 1));
      return { x: p.x + dx * t, y: p.y + dy * t };
    };
    const a = inset(corners[(i + corners.length - 1) % corners.length]!), b = inset(corners[(i + 1) % corners.length]!);
    path.push(a);
    for (let j = 1; j < 4; j++) {
      const t = j / 4, u = 1 - t;
      path.push({ x: a.x * u * u + p.x * 2 * u * t + b.x * t * t, y: a.y * u * u + p.y * 2 * u * t + b.y * t * t });
    }
    path.push(b);
  }
  return path;
}
