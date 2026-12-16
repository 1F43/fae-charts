/** Converts visible pixel ranges to data domains for chart pan and zoom. */

import type { ChartRegion } from '../interaction/interactionTools.js';
import type { NumericScale } from './NumericScale.js';

function orderedDomain(first: number, second: number) {
  return { min: Math.min(first, second), max: Math.max(first, second) };
}

type PixelMapping = NumericScale | ((pixel: number) => number);

function mappedDomain(mapping: PixelMapping, start: number, end: number) {
  return typeof mapping === 'function' ? orderedDomain(mapping(start), mapping(end)) : domainFromPixels(mapping, start, end);
}

export function regionDomains(region: ChartRegion, x: PixelMapping, y: PixelMapping, yRight?: PixelMapping) {
  return {
    x: mappedDomain(x, region.left, region.right),
    y: mappedDomain(y, region.top, region.bottom),
    ...(yRight && { yRight: mappedDomain(yRight, region.top, region.bottom) }),
  };
}

export function domainFromPixels(
  scale: NumericScale,
  minimumPixel: number,
  maximumPixel: number,
) {
  const first = scale.fromPixel(minimumPixel);
  const second = scale.fromPixel(maximumPixel);
  const next = orderedDomain(first, second);
  return validDomain(next) ? next : scale.getDomain();
}

export function zoomDomain(
  scale: NumericScale,
  anchor: number,
  factor: number,
) {
  const domain = scale.getDomain();
  if (scale.type === 'log') {
    const minimum = Math.log10(domain.min);
    const maximum = Math.log10(domain.max);
    const transformedAnchor = Math.log10(anchor);
    const next = {
      min: 10 ** (transformedAnchor + (minimum - transformedAnchor) * factor),
      max: 10 ** (transformedAnchor + (maximum - transformedAnchor) * factor),
    };
    return validDomain(next) ? next : domain;
  }
  const next = {
    min: anchor + (domain.min - anchor) * factor,
    max: anchor + (domain.max - anchor) * factor,
  };
  return validDomain(next) ? next : domain;
}

// Narrower spans lose float resolution, so pixel round-trips collapse the domain.
const MIN_RELATIVE_SPAN = 1e-9;

export function validDomain(domain: { min: number; max: number }) {
  return (
    Number.isFinite(domain.min) &&
    Number.isFinite(domain.max) &&
    domain.max - domain.min > Math.max(Math.abs(domain.min), Math.abs(domain.max)) * MIN_RELATIVE_SPAN
  );
}
