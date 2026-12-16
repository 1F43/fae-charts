/** Tracks chart draw planes and their order for frame rendering. */

import type { RenderContext } from './RenderContext.js';

export type RenderPlaneId = 'base' | 'interaction' | (string & {});

export enum RenderInvalidation {
  None = 0,
  Data = 1 << 0,
  Geometry = 1 << 1,
  Scale = 1 << 2,
  Layout = 1 << 3,
  Style = 1 << 4,
  Interaction = 1 << 5,
  Surface = 1 << 6,
  All = Data | Geometry | Scale | Layout | Style | Interaction | Surface,
}

export interface RenderFrameContext {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly renderContext: RenderContext;
  /** Present during a financial axis-background pass; null denotes the main/time axes. */
  readonly axisPaneIndex?: number | null;
}

export interface RenderLayer {
  readonly id: string;
  readonly plane: RenderPlaneId;
  readonly zIndex?: number;
  /** Background layers paint before financial series; content is the default. */
  readonly phase?: 'background' | 'content';
  readonly visible?: boolean;
  /** Financial-chart axis tint pass, after axis surfaces and before tick/overlay text. */
  renderAxisBackground?(frame: RenderFrameContext): void;
  render(frame: RenderFrameContext): void;
  dispose?(): void;
}

type PlaneState = {
  layers: RenderLayer[];
  invalidation: RenderInvalidation;
  compiled: boolean;
};

/**
 * Ordered logical layer registry. It deliberately does not allocate canvases:
 * callers map planes to physical surfaces according to update cadence.
 */
export class RenderGraph {
  private readonly planes = new Map<RenderPlaneId, PlaneState>();

  public add(layer: RenderLayer): () => void {
    const plane = this.getPlane(layer.plane);
    plane.layers.push(layer);
    plane.compiled = false;
    plane.invalidation = RenderInvalidation.All;
    return () => this.remove(layer);
  }

  public remove(layer: RenderLayer): void {
    const plane = this.planes.get(layer.plane);
    if (!plane) return;
    const index = plane.layers.indexOf(layer);
    if (index < 0) return;
    plane.layers.splice(index, 1);
    plane.compiled = false;
    plane.invalidation = RenderInvalidation.All;
    layer.dispose?.();
  }

  public invalidate(planeId: RenderPlaneId, invalidation: RenderInvalidation): void {
    const plane = this.getPlane(planeId);
    plane.invalidation |= invalidation;
  }

  public consumeInvalidation(planeId: RenderPlaneId): RenderInvalidation {
    const plane = this.getPlane(planeId);
    const invalidation = plane.invalidation;
    plane.invalidation = RenderInvalidation.None;
    return invalidation;
  }

  public render(planeId: RenderPlaneId, frame: RenderFrameContext, phase: 'background' | 'content' | 'axis-background' = 'content'): void {
    const plane = this.getPlane(planeId);
    if (!plane.compiled) {
      plane.layers.sort((left, right) => (left.zIndex ?? 0) - (right.zIndex ?? 0));
      plane.compiled = true;
    }
    for (const layer of plane.layers) {
      if (layer.visible === false) continue;
      const paint = phase === 'axis-background' ? layer.renderAxisBackground
        : (layer.phase ?? 'content') === phase ? layer.render : undefined;
      if (!paint) continue;
      // Each layer gets its own state scope: a failing layer neither removes the
      // layers after it nor leaks its clip or transform into them.
      const context = frame.renderContext;
      context.save?.();
      try {
        paint.call(layer, frame);
      } catch (error) {
        console.error(`Render layer "${layer.id}" failed:`, error);
      } finally {
        context.restore?.();
      }
    }
    if (phase === 'content') plane.invalidation = RenderInvalidation.None;
  }

  public dispose(): void {
    for (const plane of this.planes.values()) {
      for (const layer of plane.layers) layer.dispose?.();
      plane.layers.length = 0;
    }
    this.planes.clear();
  }

  private getPlane(id: RenderPlaneId): PlaneState {
    let plane = this.planes.get(id);
    if (plane) return plane;
    plane = { layers: [], invalidation: RenderInvalidation.All, compiled: true };
    this.planes.set(id, plane);
    return plane;
  }
}
