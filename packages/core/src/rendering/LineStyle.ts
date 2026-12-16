/** Defines line style fields for solid, dash, and dot. */

/** String-valued enum; values also match serialized annotation settings. */
export const LineStyle = {
  Solid: 'solid',
  Dash: 'dash',
  Dot: 'dot',
  DashDot: 'dash-dot',
} as const;
export type LineStyle = (typeof LineStyle)[keyof typeof LineStyle];

const patterns: Readonly<Record<LineStyle, readonly number[]>> = Object.freeze({
  solid: Object.freeze([]),
  dash: Object.freeze([8, 8]),
  dot: Object.freeze([2, 5]),
  'dash-dot': Object.freeze([8, 5, 2, 5]),
});

export function parseLineStyle(value: unknown): LineStyle | undefined {
  return value === LineStyle.Solid || value === LineStyle.Dash || value === LineStyle.Dot || value === LineStyle.DashDot
    ? value : undefined;
}

/** Explicit style wins, including Solid. Legacy patterns retain their exact appearance. */
export function resolveStrokePattern(style?: LineStyle | null, legacyPattern?: readonly number[] | null): readonly number[] {
  return style ? patterns[style] : (legacyPattern ?? patterns.solid);
}

/** Butt caps keep the visible lengths equal to the declared intervals at every width. */
export function resolveStrokeCap(style: LineStyle | null | undefined, fallback: CanvasLineCap): CanvasLineCap {
  return style && style !== LineStyle.Solid ? 'butt' : fallback;
}
