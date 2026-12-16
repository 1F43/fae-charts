/** Calculates pan velocity and fallback momentum for chart gestures. */

export interface PanVelocityInput {
  lastPanTs: number;
  nowTs: number;
  lastRightOffset: number;
  currentRightOffset: number;
}

export function computePanVelocity(input: PanVelocityInput): { dt: number; velocity: number } {
  const dt = input.lastPanTs > 0 ? Math.max(1, input.nowTs - input.lastPanTs) : 16;
  const velocity = (input.currentRightOffset - input.lastRightOffset) / dt;
  return { dt, velocity };
}

export function shouldApplyVerticalPricePan(lockPriceScale: boolean | undefined, dy: number): boolean {
  return !lockPriceScale && Math.abs(dy) > 0;
}

export interface FallbackMomentumPlan {
  startOffset: number;
  targetOffset: number;
  durationMs: number;
}

export function buildFallbackMomentumPlan(
  rightOffset: number,
  velocity: number,
  distanceFactor = 220,
  durationMs = 220
): FallbackMomentumPlan {
  const distance = velocity * distanceFactor;
  return {
    startOffset: rightOffset,
    targetOffset: rightOffset + distance,
    durationMs,
  };
}

export function shouldRunFallbackMomentum(velocity: number, threshold = 0.01): boolean {
  return Math.abs(velocity) >= threshold;
}

export function easeOutQuadratic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 2);
}
