/** Manages pointer movement for color scale legend. */

import { formatChartValue } from '@fae-suite/charts-core';
import type { HeatmapColorScaleHover, HeatmapChartOptions } from './HeatmapTypes.js';

export function createHeatmapScaleLegend(host: HTMLElement, hover: (band: HeatmapColorScaleHover | null) => void) {
  const doc = host.ownerDocument;
  const frame = doc.createElement('div');
  frame.className = 'chart-heatmap-with-scale';
  const plot = doc.createElement('div');
  plot.className = 'chart-heatmap-with-scale__plot';
  const legend = doc.createElement('div');
  legend.className = 'chart-heatmap-scale';
  const heading = doc.createElement('div');
  const label = doc.createElement('span');
  const reading = doc.createElement('span');
  heading.append(label, reading);
  const ramp = doc.createElement('div');
  ramp.className = 'chart-heatmap-scale__ramp';
  const bounds = doc.createElement('div');
  const lower = doc.createElement('span');
  const upper = doc.createElement('span');
  bounds.append(lower, upper);
  legend.append(heading, ramp, bounds);
  frame.append(plot, legend);
  let format: (value: number) => string;
  let min: number, max: number;

  function clear() {
    reading.textContent = '';
    hover(null);
  }
  function move(event: PointerEvent) {
    const box = ramp.getBoundingClientRect();
    if (event.pointerType === 'touch' || !box.width) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    const span = max - min;
    const value = min + span * fraction;
    const halfBand = span * .075;
    reading.textContent = format(value);
    hover({ value, lower: Math.max(min, value - halfBand), upper: Math.min(max, value + halfBand) });
  }
  ramp.addEventListener('pointermove', move);
  ramp.addEventListener('pointerleave', clear);
  ramp.addEventListener('pointercancel', clear);
  return {
    update(root: HTMLElement, options: HeatmapChartOptions) {
      const { colorScale } = options;
      clear();
      if (!colorScale.legend) {
        if (frame.parentNode === host) {
          frame.before(root);
          frame.remove();
        }
        return;
      }
      if (root.parentNode !== plot) {
        root.before(frame);
        plot.append(root);
      }
      const start = Number.isFinite(colorScale.min) ? colorScale.min : 0;
      const end = Number.isFinite(colorScale.max) ? colorScale.max : start + 1;
      min = Math.min(start, end);
      max = Math.max(start, end);
      format = value => formatChartValue(value, options.locale, options.maxDecimalPlaces);
      label.textContent = typeof colorScale.legend === 'object' ? colorScale.legend.label ?? 'Value' : 'Value';
      lower.textContent = format(min);
      upper.textContent = format(max);
      const stops = colorScale.colors.filter(color => color.trim());
      const fallback = stops[0] ?? 'var(--chart-surface, var(--surface-primary))';
      ramp.style.backgroundImage = `linear-gradient(to right in srgb, ${(stops.length >= 2 ? stops : [fallback, fallback]).join(', ')})`;
    },
    dispose() {
      ramp.removeEventListener('pointermove', move);
      ramp.removeEventListener('pointerleave', clear);
      ramp.removeEventListener('pointercancel', clear);
      frame.remove();
    },
  };
}
