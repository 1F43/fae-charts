/** Provides cartesian navigation layout, cartesian navigation target, and default bar spacing for cartesian chart interaction. */

import {
  ChartInteractionController, type InteractionState, type PriceScaleLike, type TimeScaleLike,
} from './ChartInteractionController.js';
import { navigationDuration } from './NavigationMotion.js';
import { MouseHandler } from './MouseHandler.js';
import type { PlotBounds } from '../rendering/axisBadge.js';
import type { AxisDomain } from './navigation.js';

export interface CartesianNavigationLayout extends PlotBounds {
  x: AxisDomain;
  y: AxisDomain;
  uniformZoom?: boolean;
  xReversed: boolean;
  yReversed: boolean;
  yRightReversed?: boolean;
  yType: 'linear' | 'log';
  yRight?: AxisDomain | null;
  yRightType?: 'linear' | 'log' | null;
  xAxisPosition: 'top' | 'bottom';
  yAxisPosition: 'left' | 'right';
}

export interface CartesianNavigationTarget {
  getInteractionLayout(): CartesianNavigationLayout | null;
  setPanning?(active: boolean): void;
  panHorizontal(delta: number): unknown;
  panVertical(delta: number): unknown;
  zoomHorizontalAt(position: number, scale: number): unknown;
  zoomVerticalAt(position: number, scale: number): unknown;
  setInteractionDomains(domains: { x?: AxisDomain; y?: AxisDomain; yRight?: AxisDomain }): void;
  resetView(): void;
}

const DEFAULT_BAR_SPACING = 6;
const AXIS_ZOOM_GAIN = 0.25;

export class CartesianChartInteraction {
  private state: InteractionState = {
    panScrollActive: false,
    panScrollX: 0,
    lastPanVelocity: 0,
    lastPanTs: 0,
    lastPanRightOffset: 0,
    kineticAnimation: null,
  };
  private readonly interactionController: ChartInteractionController;
  private readonly mouseHandler: MouseHandler;
  private axisTravel = { x: 0, y: 0 };
  private destroyed = false;

  public constructor(
    private readonly element: HTMLElement,
    private readonly model: CartesianNavigationTarget,
    private readonly requestRender: () => void,
    options: { allowPan: boolean; allowZoom: boolean },
  ) {
    this.interactionController = new ChartInteractionController({
      motionEnabled: () => navigationDuration(element) > 0,
      onPanStateChange: active => {
        if (!model.setPanning) return;
        model.setPanning(active);
        if (!active && !this.destroyed) requestRender();
      },
      timeScale: new CartesianTimeScaleAdapter(model),
      priceScale: new CartesianPriceScaleAdapter(model),
      requestRender,
    });
    const modeAt = (x: number, y: number) => interactionMode(model, x, y, options.allowZoom);
    this.mouseHandler = new MouseHandler(
      element,
      {
        onPan: (deltaX, deltaY) => {
          this.state = this.interactionController.onPan(
            this.state,
            deltaX,
            deltaY,
          );
        },
        onPanEnd: () => {
          this.state = this.interactionController.onPanEnd(
            this.state,
            () => undefined,
          );
        },
        onZoomAt: (x, y, scale) => {
          const plot = model.getInteractionLayout();
          if (!plot?.uniformZoom) return false;
          this.state = this.interactionController.cancelMomentum(this.state);
          const factor = 1 / Math.max(0.1, 1 + scale / 10);
          const zoom = ({ min,max }: AxisDomain, ratio: number) => {
            const anchor = min + (max-min)*ratio;
            return { min: anchor + (min-anchor)*factor, max: anchor + (max-anchor)*factor };
          };
          const u = (x-plot.left)/(plot.right-plot.left), v = (y-plot.top)/(plot.bottom-plot.top);
          model.setInteractionDomains({ x: zoom(plot.x,plot.xReversed ? 1-u : u), y: zoom(plot.y,plot.yReversed ? v : 1-v) });
          return true;
        },
        onZoom: (x, scale) => {
          this.state = this.interactionController.onZoom(this.state, x, scale);
        },
        getInteractionMode: modeAt,
        onMouseDown: (x, y) => {
          this.state = this.interactionController.cancelMomentum(this.state);
          this.axisTravel = { x: 0, y: 0 };
          if (this.state.priceAxisDragging) this.state = this.interactionController.onAxisDragEnd(this.state, 'priceAxis', () => {});
          if (this.state.timeAxisDragging) this.state = this.interactionController.onAxisDragEnd(this.state, 'timeAxis', () => {});
          return !options.allowPan && modeAt(x, y) === 'chart';
        },
        onMouseMove: (x, y) => {
          if (!this.state.panScrollActive && !this.state.priceAxisDragging && !this.state.timeAxisDragging) {
            setCursor(element, modeAt(x, y), options.allowPan);
          }
        },
        onDoubleClick: (x, y) => {
          if (modeAt(x, y) !== 'none') this.reset();
        },
        onAxisDrag: (mode, dx, dy, event) => {
          const rect = element.getBoundingClientRect();
          const x = event.clientX - rect.left, y = event.clientY - rect.top;
          this.axisTravel.x += dx;
          this.axisTravel.y += dy;
          this.state = this.interactionController.onAxisDrag(
            this.state,
            mode,
            this.axisTravel.x,
            this.axisTravel.y,
            x,
            y,
            AXIS_ZOOM_GAIN,
            (nextMode) => setCursor(element, nextMode),
            { x: x - this.axisTravel.x, y: y - this.axisTravel.y },
          );
        },
        onAxisDragEnd: (mode, event) => {
          this.axisTravel = { x: 0, y: 0 };
          const rect = element.getBoundingClientRect();
          this.state = this.interactionController.onAxisDragEnd(
            this.state,
            mode,
            () =>
              setCursor(
                element,
                modeAt(event.clientX - rect.left, event.clientY - rect.top),
                options.allowPan,
              ),
          );
        },
        onAxisWheel: (mode, x, y, scale) => {
          this.state = this.interactionController.onAxisWheel(
            this.state,
            mode,
            x,
            y,
            scale,
            AXIS_ZOOM_GAIN,
            (nextMode) => setCursor(element, nextMode),
          );
        },
      },
      {
        allowPan: options.allowPan,
        allowWheelZoom: options.allowZoom,
        allowPinchZoom: options.allowZoom,
      },
    );
  }

  public reset(): void {
    this.cancelMomentum();
    this.model.resetView();
    this.requestRender();
  }

  public cancelMomentum(): void {
    this.mouseHandler.cancelMotion();
    this.state = this.interactionController.cancelMomentum(this.state);
  }

  public destroy(): void {
    this.destroyed = true;
    this.mouseHandler.destroy();
    this.interactionController.destroy();
    this.element.style.removeProperty('cursor');
  }
}

class CartesianTimeScaleAdapter implements TimeScaleLike {
  private rightOffsetValue = 0;
  private scrollStartX: number | null = null;
  private scrollStartOffset = 0;
  private scaleStart: {
    x: number;
    domain: { min: number; max: number };
    edge: number;
    reverse: boolean;
  } | null = null;

  public constructor(private readonly model: CartesianNavigationTarget) {}

  public barSpacing(): number {
    return DEFAULT_BAR_SPACING;
  }

  public rightOffset(): number {
    return this.rightOffsetValue;
  }

  public startScroll(x: number): void {
    this.scrollStartX = x;
    this.scrollStartOffset = this.rightOffsetValue;
  }

  public scrollTo(x: number): void {
    if (this.scrollStartX === null) return;
    this.setRightOffset(
      this.scrollStartOffset + (this.scrollStartX - x) / DEFAULT_BAR_SPACING,
    );
  }

  public endScroll(): void {
    this.scrollStartX = null;
  }

  public setRightOffset(offset: number): void {
    if (!Number.isFinite(offset)) return;
    const deltaPixels = -(offset - this.rightOffsetValue) * DEFAULT_BAR_SPACING;
    this.rightOffsetValue = offset;
    this.model.panHorizontal(deltaPixels);
  }

  public zoom(x: number, scale: number): void {
    this.model.zoomHorizontalAt(x, scale);
  }

  public startScale(x: number): void {
    const layout = this.model.getInteractionLayout();
    if (!layout) return;
    this.endScroll();
    this.scaleStart = { x, domain: layout.x, edge: layout.xReversed ? layout.left : layout.right, reverse: layout.xReversed };
  }

  public scaleTo(x: number): void {
    const start = this.scaleStart;
    if (!start) return;
    const distance = (pixel: number) => Math.max(1, start.reverse ? pixel - start.edge : start.edge - pixel);
    const startDistance = distance(start.x);
    const currentDistance = distance(x);
    const span =
      (start.domain.max - start.domain.min) *
      (startDistance / currentDistance);
    this.model.setInteractionDomains({
      x: {
        min: start.domain.max - span,
        max: start.domain.max,
      },
    });
  }

  public endScale(): void {
    this.scaleStart = null;
  }
}

class CartesianPriceScaleAdapter implements PriceScaleLike {
  private scaleStart: CartesianNavigationLayout | null =
    null;
  private scaleStartY = 0;

  public constructor(private readonly model: CartesianNavigationTarget) {}

  public pan(deltaY: number): void {
    this.model.panVertical(-deltaY);
  }

  public startScale(y: number): void {
    this.scaleStart = this.model.getInteractionLayout();
    this.scaleStartY = y;
  }

  public scaleTo(y: number): void {
    const start = this.scaleStart;
    if (!start) return;
    const height = Math.max(1, start.bottom - start.top);
    const normalized = Math.min(
      1,
      Math.max(0, 1 - (this.scaleStartY - start.top) / height),
    );
    const zoom = Math.max(
      0.1,
      Math.min(10, Math.exp(-(y - this.scaleStartY) / (height * 0.5))),
    );
    this.model.setInteractionDomains({
      y: scaledDomain(start.y, start.yType, start.yReversed ? 1 - normalized : normalized, zoom),
      yRight:
        start.yRight && start.yRightType
          ? scaledDomain(start.yRight, start.yRightType, start.yRightReversed ? 1 - normalized : normalized, zoom)
          : undefined,
    });
  }

  public endScale(): void {
    this.scaleStart = null;
  }

  public zoomAt(y: number, scale: number): void {
    this.model.zoomVerticalAt(y, scale);
  }
}

function interactionMode(
  model: CartesianNavigationTarget,
  x: number,
  y: number,
  zoom: boolean,
): "chart" | "priceAxis" | "timeAxis" | "none" {
  const layout = model.getInteractionLayout();
  if (!layout) return 'none';
  if (
    zoom &&
    y >= layout.top &&
    y <= layout.bottom &&
    ((layout.yAxisPosition === 'left' && x >= 0 && x <= layout.left) ||
      ((layout.yAxisPosition === 'right' || layout.yRight) && x >= layout.right && x <= layout.width))
  ) {
    return "priceAxis";
  }
  if (
    zoom &&
    x >= layout.left &&
    x <= layout.right &&
    (layout.xAxisPosition === 'top' ? y >= 0 && y <= layout.top : y >= layout.bottom && y <= layout.height)
  ) {
    return "timeAxis";
  }
  return x >= layout.left && x <= layout.right && y >= layout.top && y <= layout.bottom ? 'chart' : 'none';
}

function setCursor(
  element: HTMLElement,
  mode: "chart" | "priceAxis" | "timeAxis" | 'none',
  pan = true,
): void {
  element.style.cursor =
    mode === "priceAxis"
      ? "ns-resize"
      : mode === "timeAxis"
        ? "ew-resize"
        : mode === 'chart' && pan ? 'grab' : '';
}

function scaledDomain(
  domain: { min: number; max: number },
  type: "linear" | "log",
  normalized: number,
  zoom: number,
): { min: number; max: number } {
  const minimum = type === "log" ? Math.log10(domain.min) : domain.min;
  const maximum = type === "log" ? Math.log10(domain.max) : domain.max;
  const range = (maximum - minimum) / zoom;
  const anchor = minimum + normalized * (maximum - minimum);
  const next = {
    min: anchor - normalized * range,
    max: anchor + (1 - normalized) * range,
  };
  return type === "log" ? { min: 10 ** next.min, max: 10 ** next.max } : next;
}
