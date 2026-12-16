/** Provides observations for ohlc. */

import type { OhlcPoint } from '../cartesian/CartesianTypes.js';

export function validOhlc({ time, open, high, low, close }: OhlcPoint): boolean {
  return [time, open, high, low, close].every(Number.isFinite) &&
    low <= Math.min(open, close) && high >= Math.max(open, close);
}
