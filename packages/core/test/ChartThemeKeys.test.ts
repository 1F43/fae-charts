/** Checks that chart theme keys uses the shared corner radius for the tooltip and honors its own override. */

import { describe, expect, it } from 'vitest';
import { chartAppearanceKeys, presentationOf, readChartAppearance, referenceDashOf } from '../src/theme/appearance';
import { chartTheme, CHART_FONT_FAMILY_RESOURCE } from '../src/theme/ChartThemeKeys';
import { resolveChartStyle } from '../src/theme/resolveChartStyle';

describe('chart package theme contract', () => {
  it('uses the shared corner radius for the tooltip and honors its own override', () => {
    const host = document.body.appendChild(document.createElement('div'));
    try {
      host.style.setProperty('--corner-radius', '6px');
      host.style.setProperty('--card-radius', '10px');
      expect(resolveChartStyle(host).tooltipRadius).toBe(6);
      host.style.setProperty('--chart-tooltip-radius', '12px');
      expect(resolveChartStyle(host).tooltipRadius).toBe(12);
    } finally {
      host.remove();
    }
  });

  it('uses stable ordinary chart resource names', () => {
    expect(chartTheme.background).toBe('var(--chart-background)');
    expect(chartTheme.text).toBe('var(--chart-text)');
    expect(chartTheme.positive).toBe('var(--chart-positive)');
    expect(CHART_FONT_FAMILY_RESOURCE).toBe('--chart-font-family');
    for (const value of Object.values(chartTheme)) expect(value).toMatch(/^var\(--chart-[a-z-]+\)$/);
  });

  it('uses the motion policy on the host for chart and navigation timing', () => {
    const host = document.body.appendChild(document.createElement('div'));
    try {
      host.style.setProperty('--animation-enabled', '0');
      expect(presentationOf(readChartAppearance(host).metrics)).toMatchObject({
        animationDuration: 0, animationUpdateDuration: 0,
      });
      host.style.setProperty('--animation-enabled', '1');
      host.style.setProperty('--motion-scale', '0.5');
      expect(presentationOf(readChartAppearance(host).metrics).animationDuration)
        .toBe(presentationOf().animationDuration / 2);
    } finally {
      host.remove();
    }
  });

  it('keeps presentation settings local to a host and refreshes lengths, fractions and dashes', () => {
    const host = document.body.appendChild(document.createElement('div'));
    try {
      const defaults = presentationOf();
      const defaultMetrics = readChartAppearance(host).metrics;
      expect(defaultMetrics.crosshairDash).toEqual([4, 2]);
      expect(defaultMetrics.markerDash).toEqual([2, 4]);
      expect(referenceDashOf(defaultMetrics)).toEqual([2, 4]);
      host.style.setProperty(chartAppearanceKeys.plotPadding, '19px');
      host.style.setProperty('--chart-area-opacity', '37%');
      host.style.setProperty('--chart-volume-height', '0.25');
      host.style.setProperty('--chart-crosshair-dash', 'none');
      const { metrics } = readChartAppearance(host);
      expect(presentationOf(metrics)).toMatchObject({ plotPadding: 19, areaOpacity: 0.37, volumeHeight: 0.25 });
      expect(metrics.crosshairDash).toEqual([]);
      expect(metrics.markerDash).toEqual([]);
      expect(referenceDashOf(metrics)).toEqual([]);
      host.style.setProperty('--chart-marker-dash', '3px 6px');
      host.style.removeProperty('--chart-area-opacity');
      const refreshed = readChartAppearance(host);
      expect(refreshed.metrics.markerDash).toEqual([3, 6]);
      expect(presentationOf(refreshed.metrics).areaOpacity).toBe(defaults.areaOpacity);
      expect(presentationOf(metrics).areaOpacity).toBe(0.37);
    } finally { host.remove(); }
  });
});
