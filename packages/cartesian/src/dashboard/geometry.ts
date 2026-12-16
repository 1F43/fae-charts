/** Builds rectangular mark bounds and validates numeric ranges before rendering. */

export function rectangle(x1: number, y1: number, x2: number, y2: number) {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
}

export function validateRange(low: number, high: number) {
  if (!Number.isFinite(low) || !Number.isFinite(high) || low > high) {
    throw new RangeError('Range bounds must be finite and ordered.');
  }
}
