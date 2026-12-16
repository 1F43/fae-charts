/** Routes chart navigation input to pan, zoom, and selection operations. */

import {
  buildFallbackMomentumPlan,
  computePanVelocity,
  easeOutQuadratic,
  shouldApplyVerticalPricePan,
  shouldRunFallbackMomentum,
} from './ChartInteractionUtils.js';
import { createKineticAnimation, type KineticAnimation } from './KineticAnimation.js';

export interface TimeScaleLike {
  barSpacing(): number;
  rightOffset(): number;
  startScroll(x: number): void;
  scrollTo(x: number): void;
  endScroll(): void;
  setRightOffset(offset: number): void;
  zoom(x: number, scale: number): void;
  startScale(x: number): void;
  scaleTo(x: number): void;
  endScale(): void;
  /** Stops a programmatic offset animation such as scroll-to-latest. */
  cancelAnimation?(): void;
}

export interface PriceScaleLike {
  pan(dy: number): void;
  startScale(y: number): void;
  scaleTo(y: number): void;
  endScale(): void;
  zoomAt(y: number, scale: number): void;
}

export interface InteractionState {
  panScrollActive: boolean;
  panScrollX: number;
  lastPanVelocity: number;
  lastPanTs: number;
  lastPanRightOffset: number;
  priceAxisDragging?: boolean;
  timeAxisDragging?: boolean;
  lockPriceScale?: boolean;
  kineticAnimation: KineticAnimation | null;
}

export interface InteractionDeps {
  motionEnabled?: () => boolean;
  onPanStateChange?(active: boolean): void;
  timeScale: TimeScaleLike;
  priceScale: PriceScaleLike;
  requestRender: () => void;
}

type AxisMode = 'priceAxis' | 'timeAxis';

export class ChartInteractionController {
  private readonly _animationFrames = new Set<number>();
  /** The one momentum animation whose frames this controller is running. */
  private _runningAnimation: KineticAnimation | null = null;
  private _destroyed = false;
  private _panning = false;

  constructor(private readonly _deps: InteractionDeps) {}

  destroy(): void {
    this._destroyed = true;
    this._cancelAnimationFrames();
    this._setPanning(false);
  }

  cancelMomentum(state: InteractionState): InteractionState {
    this._stopMotion(state);
    if (state.panScrollActive) {
      this._deps.timeScale.endScroll();
      state.panScrollActive = false;
    }
    state.lastPanVelocity = 0;
    return state;
  }

  /** Any direct navigation owns the offset: stop kinetic, fallback and
   * programmatic animations so none of them keeps moving the view. */
  private _stopMotion(state: InteractionState, keepPanning = false): void {
    state.kineticAnimation?.stop();
    state.kineticAnimation = null;
    this._runningAnimation?.stop();
    this._runningAnimation = null;
    this._cancelAnimationFrames();
    this._deps.timeScale.cancelAnimation?.();
    if (!keepPanning) this._setPanning(false);
  }

  private _setPanning(active: boolean): void {
    if (this._panning === active) return;
    this._panning = active;
    this._deps.onPanStateChange?.(active);
  }

  onPan(state: InteractionState, dx: number, dy: number, requestPresentation = true): InteractionState {
    const now = performance.now();

    if (!state.panScrollActive) {
      this._stopMotion(state, true);
      this._setPanning(true);
      this._deps.timeScale.startScroll(0);
      state.panScrollActive = true;
      state.panScrollX = 0;
      state.lastPanRightOffset = this._deps.timeScale.rightOffset();
      state.lastPanVelocity = 0;
      state.lastPanTs = now;
      state.kineticAnimation = createKineticAnimation(this._deps.timeScale.barSpacing());
      state.kineticAnimation.addPosition(this._deps.timeScale.rightOffset(), performance.now());
    }

    state.panScrollX += dx;
    this._deps.timeScale.scrollTo(state.panScrollX);
    const currentOffset = this._deps.timeScale.rightOffset();
    const { velocity } = computePanVelocity({
      lastPanTs: state.lastPanTs,
      nowTs: now,
      lastRightOffset: state.lastPanRightOffset,
      currentRightOffset: currentOffset,
    });
    state.lastPanVelocity = velocity;
    state.lastPanRightOffset = currentOffset;
    state.lastPanTs = now;

    if (shouldApplyVerticalPricePan(state.lockPriceScale, dy)) {
      this._deps.priceScale.pan(-dy);
    }
    state.kineticAnimation?.addPosition(this._deps.timeScale.rightOffset(), performance.now());
    // Scale state changes synchronously, while presentation is coalesced at the
    // chart boundary. Painting here would duplicate the render already
    // invalidated by TimeScale and lets independent canvases reach the
    // compositor with different viewport revisions.
    if (requestPresentation) this._deps.requestRender();
    return state;
  }

  onPanEnd(state: InteractionState, onAnimationFinished: (animation: KineticAnimation) => void): InteractionState {
    if (!state.panScrollActive) return state;
    this._deps.timeScale.endScroll();
    state.panScrollActive = false;

    const velocity = state.lastPanVelocity;
    state.lastPanVelocity = 0;

    if (this._deps.motionEnabled?.() === false) {
      this._stopMotion(state);
      return state;
    }
    if (state.kineticAnimation === null) {
      this._setPanning(false);
      return state;
    }

    const now = performance.now();
    const rightOffset = this._deps.timeScale.rightOffset();
    if (state.kineticAnimation.start(rightOffset, now)) {
      this._runKineticAnimation(state, onAnimationFinished);
      return state;
    }

    state.kineticAnimation = null;
    if (!shouldRunFallbackMomentum(velocity)) {
      this._setPanning(false);
      return state;
    }

    const plan = buildFallbackMomentumPlan(rightOffset, velocity);
    const start = now;
    const duration = plan.durationMs;
    const step = (ts: number) => {
      if (this._destroyed) return;
      const t = Math.min(1, (ts - start) / duration);
      const eased = easeOutQuadratic(t);
      this._deps.timeScale.setRightOffset(plan.startOffset + (plan.targetOffset - plan.startOffset) * eased);
      this._deps.requestRender();
      if (t < 1) this._requestAnimationFrame(step);
      else this._setPanning(false);
    };
    this._requestAnimationFrame(step);
    return state;
  }

  onZoom(state: InteractionState, x: number, scale: number): InteractionState {
    this._stopMotion(state);
    if (state.panScrollActive) {
      this._deps.timeScale.endScroll();
      state.panScrollActive = false;
    }
    this._deps.timeScale.zoom(x, scale);
    this._deps.requestRender();
    return state;
  }

  onAxisDrag(
    state: InteractionState,
    mode: AxisMode,
    dx: number,
    dy: number,
    localX: number,
    localY: number,
    axisZoomGain: number,
    setCursor: (mode: AxisMode) => void,
    origin?: { x: number; y: number },
  ): InteractionState {
    if (mode === 'priceAxis' && state.lockPriceScale) return state;
    this._stopMotion(state);

    // dx/dy are the gesture's travel; the threshold only gates its start.
    if (mode === 'priceAxis') {
      if (!state.priceAxisDragging && Math.abs(dy) < 2) return state;
      if (!state.priceAxisDragging) {
        this._deps.priceScale.startScale(origin?.y ?? localY);
        state.priceAxisDragging = true;
      }
      this._deps.priceScale.scaleTo(localY);
      setCursor(mode);
      this._deps.requestRender();
      return state;
    }

    if (!state.timeAxisDragging && Math.abs(dx) < 2) return state;
    if (!state.timeAxisDragging) {
      this._deps.timeScale.startScale(origin?.x ?? localX);
      state.timeAxisDragging = true;
    }
    this._deps.timeScale.scaleTo(localX);
    setCursor(mode);
    this._deps.requestRender();
    return state;
  }

  onAxisDragEnd(state: InteractionState, mode: AxisMode, setCursorFromLocalPoint: () => void): InteractionState {
    if (mode === 'priceAxis' && state.lockPriceScale) return state;
    if (mode === 'priceAxis') {
      this._deps.priceScale.endScale();
      state.priceAxisDragging = false;
    }
    if (mode === 'timeAxis') {
      this._deps.timeScale.endScale();
      state.timeAxisDragging = false;
    }
    setCursorFromLocalPoint();
    return state;
  }

  onAxisWheel(
    state: InteractionState,
    mode: AxisMode,
    x: number,
    y: number,
    scale: number,
    axisZoomGain: number,
    setCursor: (mode: AxisMode) => void,
  ): InteractionState {
    if (mode === 'priceAxis' && state.lockPriceScale) return state;
    this._stopMotion(state);

    if (mode === 'priceAxis') {
      this._deps.priceScale.zoomAt(y, scale * axisZoomGain);
      setCursor(mode);
      this._deps.requestRender();
      return state;
    }

    this._deps.timeScale.zoom(x, scale);
    setCursor(mode);
    this._deps.requestRender();
    return state;
  }

  private _runKineticAnimation(state: InteractionState, onAnimationFinished: (animation: KineticAnimation) => void): void {
    const animation = state.kineticAnimation;
    if (animation === null) return;
    this._runningAnimation = animation;

    // Finishing reports its own animation. A newer gesture may already own
    // another one, which must not be cleared by this loop's last frame.
    animation.onFinished = () => {
      if (this._runningAnimation === animation) {
        this._runningAnimation = null;
        this._setPanning(false);
      }
      if (state.kineticAnimation === animation) state.kineticAnimation = null;
      onAnimationFinished(animation);
    };

    const tick = () => {
      if (this._destroyed) return;
      const now = performance.now();
      if (animation.finished(now)) {
        animation.onFinished?.();
        return;
      }
      const pos = animation.getPosition(now);
      this._deps.timeScale.setRightOffset(pos);
      this._deps.requestRender();
      this._requestAnimationFrame(tick);
    };

    this._requestAnimationFrame(tick);
  }

  private _requestAnimationFrame(callback: FrameRequestCallback): void {
    const frame = requestAnimationFrame((time) => {
      this._animationFrames.delete(frame);
      callback(time);
    });
    this._animationFrames.add(frame);
  }

  private _cancelAnimationFrames(): void {
    for (const frame of this._animationFrames) {
      cancelAnimationFrame(frame);
    }
    this._animationFrames.clear();
  }
}
