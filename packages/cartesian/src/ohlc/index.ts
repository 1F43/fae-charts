/** Initializes ohlc. */

import { defaultMarkRadius, fitMarkRadius, type RenderContext } from '@fae-suite/charts-core';
import { validOhlc } from './observations.js';
import type { OhlcPoint } from '../cartesian/CartesianTypes.js';

export interface OhlcGlyph {
  x: number;
  open: number;
  high: number;
  low: number;
  close: number;
  width: number;
  halfWidth?: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  wickWidth?: number;
  radius?: number;
}

/** Draw one price observation in pixel coordinates. High is the upper endpoint on screen. */
export function drawOhlcGlyph(context: RenderContext, style: 'candlestick' | 'ohlc', bar: OhlcGlyph): void {
  const { x, open, high, low, close, width, fillColor, strokeColor, strokeWidth } = bar;
  const halfWidth = bar.halfWidth ?? width / 2;
  const stroke = { color: strokeColor, strokeWidth };
  if (style === 'ohlc') {
    context.drawLine(x, low, x, high, stroke);
    context.drawLine(x, open, x - halfWidth, open, stroke);
    context.drawLine(x, close, x + halfWidth, close, stroke);
    return;
  }
  const top = Math.min(open, close);
  const bottom = Math.max(open, close);
  const wick = { ...stroke, strokeWidth: bar.wickWidth ?? strokeWidth, cap: 'butt' as const };
  if (high < top) context.drawLine(x, high, x, top, wick);
  if (bottom < low) context.drawLine(x, bottom, x, low, wick);
  context.drawRoundedRect(x - halfWidth, top, width, Math.max(bottom - top, 1), {
    fillColor, strokeColor, strokeWidth, radius: fitMarkRadius(bar.radius ?? defaultMarkRadius, width, Math.max(bottom - top, 1)),
  });
}

export function groupOhlc(
  bars: readonly OhlcPoint[], intervalMs: number, originMs = 0,
): OhlcPoint[] {
  if (!Number.isSafeInteger(intervalMs) || intervalMs <= 0 || !Number.isFinite(originMs))
    throw new RangeError('Grouping requires a positive millisecond interval and a finite origin.');
  const groups: OhlcPoint[] = [];
  let lastTime = -Infinity;
  for (const bar of bars) {
    if (!validOhlc(bar))
      throw new RangeError('Invalid OHLC observation.');
    if (bar.time < lastTime) throw new RangeError('OHLC observations must be in time order.');
    lastTime = bar.time;
    const time = originMs + Math.floor((bar.time - originMs) / intervalMs) * intervalMs;
    const group = groups.at(-1);
    const { volume } = bar;
    const validVolume = volume !== undefined && Number.isFinite(volume) && volume >= 0;
    if (!group || group.time !== time) {
      const { volume: _sourceVolume, ...observation } = bar;
      groups.push({ ...observation, time, ...(validVolume ? { volume } : {}) });
    } else {
      group.high = Math.max(group.high, bar.high);
      group.low = Math.min(group.low, bar.low);
      group.close = bar.close;
      if (validVolume) group.volume = (group.volume ?? 0) + volume;
    }
  }
  return groups;
}
