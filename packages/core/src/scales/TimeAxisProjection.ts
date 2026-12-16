/** Provides time axis projection for scales. */

/** A module can cover more time than the primary candle buffer. Coordinates
 * remain owned by that module; this contract contains no market observations. */
export interface TimeAxisProjection {
  timeToCoordinate(time: number): number | null;
  coordinateToTime(x: number): number | null;
}

const intervals = [1, 5, 10, 50, 100, 250, 500, 1000, 5000, 15000, 30000,
  60000, 300000, 900000, 1800000, 3600000, 7200000, 14400000, 21600000,
  43200000, 86400000, 172800000, 604800000, 1209600000, 2592000000, 7776000000, 31536000000];

/** Bounded by screen space, never by the number of underlying minute bars. */
export function projectedTimeMarks(projection: TimeAxisProjection, left: number, right: number, spacing: number) {
  const marks: { coord: number; time: number }[] = [];
  const from = projection.coordinateToTime(left), to = projection.coordinateToTime(right);
  if (from === null || to === null || !Number.isFinite(from + to) || to <= from || right <= left || spacing <= 0) return marks;
  const capacity = Math.max(1, Math.min(512, Math.floor((right - left) / spacing)));
  const rawStep = (to - from) / capacity;
  const step = intervals.find(value => value >= rawStep) ?? Math.ceil(rawStep / 31536000000) * 31536000000;
  const first = Math.ceil(from / step) * step;
  for (let index = 0; index <= capacity && first + index * step <= to; index++) {
    const time = first + index * step, coord = projection.timeToCoordinate(time);
    if (coord === null || !Number.isFinite(coord) || coord < left || coord > right) continue;
    if (marks.length && coord - marks[marks.length - 1]!.coord < spacing) continue;
    marks.push({ coord, time });
  }
  return marks;
}
