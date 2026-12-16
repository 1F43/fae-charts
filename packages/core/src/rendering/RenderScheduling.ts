/** Defines scheduling modes and normalizes the interval between render passes. */

export type RenderSchedulingMode = 'automatic' | 'manual';

export interface RenderSchedulingOptions {
  /** Automatic invalidation is the normal library behavior. Manual mode only
   * records dirtiness until the host calls render/renderPending explicitly. */
  mode: RenderSchedulingMode;
  /** Optional upper bound for automatic rendering. Omit for display cadence. */
  maxFramesPerSecond?: number;
}

export const defaultRenderSchedulingOptions: Readonly<RenderSchedulingOptions> = Object.freeze({
  mode: 'automatic',
});

export function normalizeRenderSchedulingOptions(
  options?: Partial<RenderSchedulingOptions>,
): RenderSchedulingOptions {
  const maxFramesPerSecond = Number(options?.maxFramesPerSecond);
  return {
    mode: options?.mode === 'manual' ? 'manual' : 'automatic',
    maxFramesPerSecond: Number.isFinite(maxFramesPerSecond) && maxFramesPerSecond > 0
      ? Math.min(240, maxFramesPerSecond)
      : undefined,
  };
}

export function getMinimumRenderInterval(options: RenderSchedulingOptions): number {
  return options.maxFramesPerSecond ? 1000 / options.maxFramesPerSecond : 0;
}
