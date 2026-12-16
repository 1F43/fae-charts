/** Mounts model canvas. */

import { ChartMotion, ChartTween, type ChartReveal } from '../interaction/ChartMotion.js';
import { navigationDuration } from '../interaction/NavigationMotion.js';
import { observeChartMotion } from '../theme/motion.js';
import { attachChartReader, type ChartCursorDirection } from '../interaction/ChartReader.js';
import { canvasPng } from '../rendering/canvasImage.js';
import type { LocaleOptions } from '../localization/locale.js';
import type { ChartRuntimeHost } from '../runtime/ChartRuntime.js';
import type { ChartTooltipOptions, ChartTooltipSource } from '../tooltip/contracts.js';
import type { RenderContext } from '../rendering/RenderContext.js';
import { surfaceCorners } from '../theme/appearance.js';
import { ChartTooltipController } from '../tooltip/ChartTooltipController.js';
import { Canvas2DRenderContext } from './Canvas2DRenderContext.js';

type CanvasOptions = LocaleOptions & { tooltip?: false | ChartTooltipOptions; accessibleLabel?: string };
interface CanvasModel<O> extends ChartTooltipSource {
  setOptions(options: O): void;
  getRevision?(): number;
  prepareUpdate?(tween: ChartTween): ((ctx: RenderContext, width: number, height: number) => void) | undefined;
  entryReveal?(): ChartReveal | undefined;
  renderInteraction(ctx: RenderContext, width: number, height: number, animate?: boolean): void | boolean;
  renderStaticInteraction?(ctx: RenderContext): void;
  setPointer(x: number, y: number): boolean;
  clearPointer(): boolean;
  readDataCursor?(direction: ChartCursorDirection): string | null;
  dispose(): void;
}

export function mountModelCanvas<O extends CanvasOptions, M extends CanvasModel<O>>(
  host: HTMLElement, initial: O, model: M, renderBase: (ctx: RenderContext, width: number, height: number, progress: number) => void,
  describe: (options: O) => { label: string; summary?: string }, runtime?: ChartRuntimeHost,
  input?: { update?(canvas: HTMLCanvasElement, options: O, invalidate: () => void, refreshDescription: () => void): void; refreshTheme?(): void; allowHover?(): boolean; dispose?(): void },
) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new Error('Mount the chart in a browser document.');
  const root = doc.createElement('div');
  root.style.cssText = 'position:relative;width:100%;height:100%;min-width:0;min-height:0';
  root.style.borderRadius = surfaceCorners;
  root.style.backgroundColor = 'var(--chart-background, var(--surface-primary, transparent))';
  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%;border-radius:inherit';
  canvas.tabIndex = model.readDataCursor ? 0 : -1;
  canvas.setAttribute('role', model.readDataCursor ? 'group' : 'img');
  const overlay = doc.createElement('canvas');
  overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit';
  overlay.setAttribute('aria-hidden', 'true');
  root.append(canvas, overlay);
  const reader = attachChartReader(canvas, root, model.readDataCursor ? { move: moveCursor, clear: leave } : undefined);
  const interactionSurface = new Canvas2DRenderContext();
  const motion = new ChartMotion(canvas);
  let baseDirty = true;
  let phase: 'animationDuration' | 'animationUpdateDuration' | undefined = 'animationDuration';
  let pointer: { x: number; y: number } | undefined;
  let revision = model.getRevision?.();
  let lastWidth = 0, lastHeight = 0;
  let stopMotion: (() => void) | undefined;
  const surface = new Canvas2DRenderContext();
  let frame: number | undefined;
  let disposed = false;
  let tooltip: ChartTooltipController | undefined;

  let detachRuntime: (() => void) | undefined;
  const observer = new win.ResizeObserver(() => {
    const { clientWidth, clientHeight } = root;
    if (clientWidth !== lastWidth || clientHeight !== lastHeight) {
      lastWidth = clientWidth;
      lastHeight = clientHeight;
      invalidate();
    }
  });

  function draw() {
    frame = undefined;
    if (disposed) return;
    const { clientWidth: width, clientHeight: height } = root;
    if (!width || !height) return;
    if (baseDirty) {
      lastWidth = width;
      lastHeight = height;
      const updating = phase === 'animationUpdateDuration';
      revision = model.getRevision?.();
      const duration = phase ? navigationDuration(canvas, phase) : 0;
      phase = undefined;
      baseDirty = false;
      const direction = duration ? model.entryReveal?.() : undefined;
      const drawBase = (progress: number) => {
        surface.render(lastWidth, lastHeight, ctx => renderBase(ctx, lastWidth, lastHeight, progress));
      };
      let reveal: Animation | undefined;
      if (updating && duration) {
        const tween = new ChartTween();
        const render = direction ? undefined : model.prepareUpdate?.(tween);
        let scheduled = false;
        motion.update(direction || tween.changed ? duration : 0, progress => {
          if (!render || progress === 1) drawBase(1);
          else {
            tween.sample(progress);
            surface.render(width, height, ctx => render(ctx, width, height));
          }
          if (scheduled && pointer && input?.allowHover?.() !== false) {
            model.setPointer(pointer.x, pointer.y);
            if (frame === undefined) drawInteraction(width, height);
          }
        }, direction);
        scheduled = true;
      } else reveal = motion.play(duration, drawBase, direction);
      if (pointer && input?.allowHover?.() !== false) model.setPointer(pointer.x, pointer.y);
      if (reveal) {
        canvas.style.zIndex = '1';
        canvas.style.position = 'relative';
        interactionSurface.render(width, height, ctx => renderBase(ctx, width, height, 0));
        const restore = () => {
          if (disposed || motion.revealing) return;
          canvas.style.removeProperty('position');
          canvas.style.removeProperty('z-index');
          interactionSurface.releaseSurface();
          schedule();
        };
        reveal.finished.then(restore, restore);
      }
    }
    if (!motion.revealing) drawInteraction(width, height);
  }

  function drawInteraction(width: number, height: number) {
    interactionSurface.render(width, height, ctx => {
      if (model.renderInteraction(ctx, width, height, true)) schedule();
    });
  }

  function invalidate() {
    if (model.getRevision?.() !== revision) phase ??= 'animationUpdateDuration';
    if (motion.drawing && !phase) return;
    motion.cancel();
    baseDirty = true;
    schedule();
  }

  function refreshTheme() {
    if (disposed) return;
    phase = undefined;
    motion.cancel();
    input?.refreshTheme?.();
    revision = model.getRevision?.();
    surface.invalidateColorCache();
    interactionSurface.invalidateColorCache();
    invalidate();
  }

  function schedule() {
    if (!disposed && frame === undefined) frame = win!.requestAnimationFrame(draw);
  }

  function updateInput(options: O) {
    const refreshDescription = () => {
      const { label, summary } = describe(options);
      reader.update(options, options.accessibleLabel ?? label, summary);
    };
    input?.update?.(canvas, options, invalidate, refreshDescription);
    refreshDescription();
    if (options.tooltip === false) {
      tooltip?.dispose();
      tooltip = undefined;
    } else if (tooltip) tooltip.updateOptions(options.tooltip ?? {}, true);
    else tooltip = new ChartTooltipController(model, root, options.tooltip);
  }

  function finishMotion() { motion.finish(); }

  function move(event: PointerEvent) {
    motion.finish();
    if (event.buttons || input?.allowHover?.() === false) { leave(); return; }
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer = { x: (event.clientX - rect.left) * canvas.clientWidth / rect.width,
      y: (event.clientY - rect.top) * canvas.clientHeight / rect.height };
    if (model.setPointer(pointer.x, pointer.y)) schedule();
  }

  function leave() {
    pointer = undefined;
    if (model.clearPointer()) schedule();
  }

  function moveCursor(direction: ChartCursorDirection): string | null {
    motion.finish();
    pointer = undefined;
    const message = model.readDataCursor?.(direction) ?? null;
    if (message !== null) schedule();
    return message;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (frame !== undefined) win!.cancelAnimationFrame(frame);
    observer.disconnect();
    motion.cancel();
    stopMotion?.();
    detachRuntime?.();
    reader.dispose();
    canvas.removeEventListener('pointerdown', finishMotion);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerleave', leave);
    canvas.removeEventListener('pointercancel', leave);
    input?.dispose?.();
    tooltip?.dispose();
    model.dispose();
    surface.dispose();
    interactionSurface.dispose();
    root.remove();
  }

  try {
    host.append(root);
    surface.attachCanvas(canvas);
    interactionSurface.attachCanvas(overlay);
    updateInput(initial);
    canvas.addEventListener('pointerdown', finishMotion);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('pointercancel', leave);
    observer.observe(root);
    stopMotion = observeChartMotion(host, refreshTheme);
    detachRuntime = runtime?.registerSurface({ invalidate: refreshTheme });
    invalidate();
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    model,
    invalidate,
    invalidateInteraction: schedule,
    refreshTheme,
    dispose,
    async exportPng(includeInteraction = false) {
      if (disposed || !root.clientWidth || !root.clientHeight) throw new Error('The chart must be mounted and visible.');
      if (frame !== undefined) win!.cancelAnimationFrame(frame);
      phase = undefined;
      baseDirty = true;
      draw();
      if (!includeInteraction && model.renderStaticInteraction) {
        interactionSurface.render(root.clientWidth, root.clientHeight, ctx => model.renderStaticInteraction!(ctx));
        const image = canvasPng(canvas, overlay);
        schedule();
        return image;
      }
      return canvasPng(canvas, includeInteraction ? overlay : undefined);
    },
    setOptions(options: O) {
      if (disposed) return;
      model.setOptions(options);
      if (!model.getRevision) phase ??= 'animationUpdateDuration';
      updateInput(options);
      invalidate();
    },
  };
}
