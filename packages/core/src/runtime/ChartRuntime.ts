/** Coordinates chart surface registration and schedules style or layout invalidation. */

import { RenderColors } from '../rendering/colors.js';

export type ChartRuntimeInvalidation = 'style' | 'layout' | 'all';

export interface ChartRuntimeSurface {
  invalidate(kind: ChartRuntimeInvalidation): void;
}

/** Surface hosts need registration, without access to a consumer's theme type. */
export interface ChartRuntimeHost {
  registerSurface(surface: ChartRuntimeSurface): () => void;
}

/**
 * Shared lifetime boundary for chart resources and surfaces.
 *
 * Applications provide theme values and decide when to change them. The
 * runtime only invalidates its own resources and registered surfaces; it has
 * no knowledge of DOM theme classes, panels, providers, or application data.
 */
export class ChartRuntime<Theme extends object = Record<string, string>> implements ChartRuntimeHost {
  public readonly colors = new RenderColors();
  private readonly surfaces = new Set<ChartRuntimeSurface>();
  private themeRevision = 0;

  public constructor(private theme: Readonly<Theme>) {}

  public getTheme(): Readonly<Theme> {
    return this.theme;
  }

  public getThemeRevision(): number {
    return this.themeRevision;
  }

  public setTheme(theme: Readonly<Theme>, affectsLayout = false): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.themeRevision += 1;
    this.colors.clear();
    this.invalidate(affectsLayout ? 'layout' : 'style');
  }

  public registerSurface(surface: ChartRuntimeSurface): () => void {
    this.surfaces.add(surface);
    return () => this.surfaces.delete(surface);
  }

  public invalidate(kind: ChartRuntimeInvalidation): void {
    for (const surface of this.surfaces) surface.invalidate(kind);
  }

  public dispose(): void {
    this.surfaces.clear();
    this.colors.clear();
  }
}
