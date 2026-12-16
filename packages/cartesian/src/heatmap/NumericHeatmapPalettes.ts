/** Provides numeric heatmap palettes for heatmap. */

import { canvasColors } from '@fae-suite/charts-core';

const dark = `var(--chart-heatmap-ramp-dark, ${canvasColors.background})`;
const light = `var(--chart-heatmap-ramp-light, ${canvasColors.surface})`;
const neutral = `var(--chart-heatmap-ramp-neutral, ${canvasColors.textMuted})`;
const blue = `var(--chart-heatmap-ramp-blue, ${canvasColors.accent})`;
const green = `var(--chart-heatmap-ramp-green, ${canvasColors.positive})`;
const red = `var(--chart-heatmap-ramp-red, ${canvasColors.negative})`;
const orange = `var(--chart-heatmap-ramp-orange, ${canvasColors.warning})`;
const violet = `var(--chart-heatmap-ramp-violet, ${canvasColors.auxiliary})`;
const pink = `var(--chart-heatmap-ramp-pink, color-mix(in oklab, ${red}, ${violet}))`;
const yellow = `var(--chart-heatmap-ramp-yellow, ${orange})`;
const mix = (base: string, end: string) => `color-mix(in oklab, ${base}, ${end})`;
const between = (from: string, to: string) => [from, mix(from, to), to];
const stops = (name: string, side: string, colors: readonly string[]) =>
  colors.map((color, index) => `var(--chart-heatmap-${name}${side}-${index + 1}, ${color})`);

function sequential(name: string, colors: readonly string[]) {
  const ramp = stops(name, '', colors);
  return { positiveColors: ramp, negativeColors: ramp };
}

function diverging(name: string, negative: readonly string[], positive: readonly string[]) {
  return { positiveColors: stops(name, '-positive', positive), negativeColors: stops(name, '-negative', negative) };
}

export const numericHeatmapPalettes = {
  DarkToOrange: sequential('dark-to-orange', between(dark, orange)),
  DarkToRed: sequential('dark-to-red', between(dark, red)),
  LightToRed: sequential('light-to-red', between(light, red)),
  Grayscale: sequential('grayscale', between(dark, canvasColors.text)),
  VioletToYellow: sequential('violet-to-yellow', [violet, blue, mix(blue, green), green, yellow]),
  VioletToYellow2: sequential('violet-to-yellow-2', [mix(dark, violet), violet, pink, orange, yellow]),
  RedToLightToGreen: diverging('red-to-light-to-green', between(light, red), between(light, green)),
  OrangeToDarkToGreen: diverging('orange-to-dark-to-green', between(dark, orange), between(dark, green)),
  RedToDarkToGreen: diverging('red-to-dark-to-green', between(dark, red), between(dark, green)),
  DarkToVioletToRed: sequential('dark-to-violet-to-red', [dark, violet, red]),
  DarkToBlue: sequential('dark-to-blue', between(dark, blue)),
  DarkToBlueToGreen: sequential('dark-to-blue-to-green', [dark, blue, green]),
  DarkToGreen: sequential('dark-to-green', between(dark, green)),
  DarkToRedToLight: sequential('dark-to-red-to-light', [dark, red, light]),
  LightToPink: sequential('light-to-pink', between(light, pink)),
  LightToBlue: sequential('light-to-blue', between(light, blue)),
  LightToDarkToGreen: sequential('light-to-dark-to-green', [light, dark, green]),
  LightToGreen: sequential('light-to-green', between(light, green)),
  LightToPinkToRed: sequential('light-to-pink-to-red', [light, pink, red]),
  PinkRedGraBlue: diverging('pink-red-gray-blue', [neutral, red, pink], [neutral, mix(neutral, blue), blue]),
} as const;

export type NumericHeatmapPaletteId = keyof typeof numericHeatmapPalettes;
