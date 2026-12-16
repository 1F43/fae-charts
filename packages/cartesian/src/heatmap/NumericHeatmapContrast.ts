/** Provides numeric heatmap contrast for heatmap. */

import { parseRenderColor } from '@fae-suite/charts-core';

function luminance(rgb: readonly number[]): number {
  const linear = rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

/** A bounded-LUT color transform; it never changes alpha or manufactures cells.
 * An opaque background is required because the actual underlying color otherwise
 * is unknown. An unreachable target uses the best possible RGB at existing alpha.
 */
export function createHeatmapContrast(backgroundColor: string | undefined, minimumRatio: number | undefined): (color: string) => string {
  const identity = (color: string) => color;
  if (!backgroundColor || !Number.isFinite(minimumRatio) || minimumRatio! <= 1) return identity;
  const background = parseRenderColor(backgroundColor);
  if (background[3] !== 1) return identity;
  const target = Math.min(21, minimumRatio!);
  const backgroundLuminance = luminance(background);
  return color => {
    const [r, g, b, alpha] = parseRenderColor(color);
    if (alpha <= 0) return color;
    const source = [r, g, b];
    const contrast = (rgb: readonly number[]) => {
      const painted = luminance(rgb.map((channel, index) => channel * alpha + background[index]! * (1 - alpha)));
      return (Math.max(painted, backgroundLuminance) + 0.05) / (Math.min(painted, backgroundLuminance) + 0.05);
    };
    if (contrast(source) >= target) return color;
    const endpoint = contrast([255, 255, 255]) >= contrast([0, 0, 0]) ? 255 : 0;
    const tint = (amount: number) => source.map(channel => channel + (endpoint - channel) * amount);
    let low = 0, high = 1;
    // Once moving to the chosen extreme passes the background luminance, contrast
    // is monotonic. The source starts inside the insufficient-contrast interval.
    if (contrast([endpoint, endpoint, endpoint]) >= target) {
      for (let iteration = 0; iteration < 16; iteration += 1) {
        const middle = (low + high) / 2;
        if (contrast(tint(middle)) >= target) high = middle;
        else low = middle;
      }
    }
    const rgb = tint(high).map(channel => endpoint === 255 ? Math.ceil(channel) : Math.floor(channel));
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(6)})`;
  };
}
