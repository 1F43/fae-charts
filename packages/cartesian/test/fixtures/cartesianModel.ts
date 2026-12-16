/** Supplies a chart context and baseline options for testing the Cartesian model. */

import { vi } from 'vitest';
import type { RenderContext } from '@fae-suite/charts-core';
import type { CartesianChartOptions } from '@fae-suite/charts-cartesian';

export function createContext(): RenderContext {
  return {
    drawImage: vi.fn(),
    drawRoundedRect: vi.fn(),
    drawRect: vi.fn(),
    drawLine: vi.fn(),
    drawText: vi.fn(),
    drawCircle: vi.fn(),
    drawArc: vi.fn(),
    drawPath: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clipRect: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    clear: vi.fn(),
    getFont: vi.fn(() => "font"),
    measureText: vi.fn((text: string) => text.length * 6),
    invalidateColorCache: vi.fn(),
  };
}

export function options(pointCount = 5): CartesianChartOptions {
  return {
    xAxis: { title: "X", includeZero: true },
    yAxis: { title: "Y", includeZero: true },
    series: [
      {
        id: "line",
        name: "Line",
        color: "var(--chart-accent)",
        lineWidth: 2,
        data: Array.from({ length: pointCount }, (_, index) => ({
          x: index + 1,
          y: (index + 1) ** 2,
        })),
        points: { visible: true, radius: 3 },
        area: {
          baseline: "domain-min" as const,
          fill: {
            kind: "linear-gradient" as const,
            coordinates: "relative" as const,
            x0: 0,
            y0: 0,
            x1: 0,
            y1: 1,
            stops: [
              { offset: 0, color: "var(--chart-accent)" },
              { offset: 1, color: "rgba(0, 0, 0, 0)" },
            ],
          },
        },
      },
    ],
    markerLines: [
      {
        id: "marker",
        axis: "x" as const,
        value: 3,
        label: "M",
        color: "var(--chart-warning)",
        dash: [4, 4],
        arrow: { size: 10 },
      },
    ],
  };
}

