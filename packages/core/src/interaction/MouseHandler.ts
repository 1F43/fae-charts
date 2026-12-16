/** Normalizes pointer and mouse gestures before passing them to chart interactions. */

import { NavigationMotion, wheelZoomDelta } from './NavigationMotion.js';
import { requiredAt } from '../data/arrayAccess.js';
/**
 * MouseHandler
 * Handles mouse wheel zoom, mouse drag pan, and touch pan/pinch.
 */

export interface MouseHandlerOptions {
  allowPan: boolean;
  allowWheelZoom: boolean;
  allowPinchZoom: boolean;
  invertWheel: boolean;
  zoomSpeed: number;
}

export const defaultMouseHandlerOptions: MouseHandlerOptions = {
  allowPan: true,
  allowWheelZoom: true,
  allowPinchZoom: true,
  invertWheel: false,
  zoomSpeed: 1,
};

export interface MouseHandlerCallbacks {
  onPan(dx: number, dy: number, event: MouseEvent | TouchEvent): void;
  onPanEnd(): void;
  onZoom(x: number, scale: number): void;
  onZoomAt?(x: number, y: number, scale: number): boolean;
  onWheel?(x: number, y: number, event: WheelEvent): boolean | void;
  onMouseDown?(x: number, y: number, event: MouseEvent): boolean | void;
  onMouseMove?(x: number, y: number, event: MouseEvent): boolean | void;
  onMouseUp?(x: number, y: number, event: MouseEvent): void;
  onDoubleClick?(x: number, y: number, event: MouseEvent): void;
  onClick?(x: number, y: number, event: MouseEvent): void;
  onCrosshairMove?(x: number, y: number, event: MouseEvent): void;
  onCrosshairLeave?(event: MouseEvent): void;
  getInteractionMode?(x: number, y: number, event: MouseEvent): 'chart' | 'priceAxis' | 'timeAxis' | 'none';
  onAxisDrag?(mode: 'priceAxis' | 'timeAxis', dx: number, dy: number, event: MouseEvent): void;
  onAxisDragEnd?(mode: 'priceAxis' | 'timeAxis', event: MouseEvent): void;
  onAxisWheel?(mode: 'priceAxis' | 'timeAxis', x: number, y: number, scale: number, event: WheelEvent): void;
}

export class MouseHandler {
  private _options: MouseHandlerOptions;
  private _callbacks: MouseHandlerCallbacks;
  private _element: HTMLElement;
  private readonly motion: NavigationMotion;

  private _isPanning = false;
  private _isMousePrimaryDown = false;
  private _lastMouseDownTs = 0;
  private _lastMouseDownX = 0;
  private _lastMouseDownY = 0;
  private _axisDragMode: 'priceAxis' | 'timeAxis' | null = null;
  private _panStartX = 0;
  private _panStartY = 0;
  private _initialPinchDistance: number | null = null;
  private readonly _window: Window | null;
  private readonly _processedMoves = new WeakSet<MouseEvent>();

  constructor(element: HTMLElement, callbacks: MouseHandlerCallbacks, options?: Partial<MouseHandlerOptions>) {
    this._element = element;
    this.motion = new NavigationMotion(element);
    this._window = element.ownerDocument.defaultView;
    this._callbacks = callbacks;
    this._options = { ...defaultMouseHandlerOptions, ...options };
    this._bindEvents();
  }

  updateOptions(options?: Partial<MouseHandlerOptions>): void {
    this._options = {
      ...defaultMouseHandlerOptions,
      ...this._options,
      ...options,
    };
  }

  cancelMotion() { this.motion.cancel(); }

  destroy(): void {
    this.cancelMotion();
    this._element.removeEventListener('mousedown', this._onMouseDown);
    this._window?.removeEventListener('mousemove', this._onMouseMove);
    this._window?.removeEventListener('mouseup', this._onMouseUp);
    this._element.removeEventListener('wheel', this._onWheel);
    this._element.removeEventListener('click', this._onClick);
    this._element.removeEventListener('dblclick', this._onDoubleClick);
    this._element.removeEventListener('mousemove', this._onCrosshairMove);
    this._element.removeEventListener('mouseleave', this._onCrosshairLeave);
    this._element.removeEventListener('touchstart', this._onTouchStart);
    this._element.removeEventListener('touchmove', this._onTouchMove);
    this._element.removeEventListener('touchend', this._onTouchEnd);
    this._element.removeEventListener('touchcancel', this._onTouchEnd);
    this._element.removeEventListener('contextmenu', this._onContextMenu);
    this._window?.removeEventListener('blur', this._onWindowBlur);
  }

  private _bindEvents(): void {
    this._element.addEventListener('mousedown', this._onMouseDown, {
      passive: false,
    });
    this._window?.addEventListener('mousemove', this._onMouseMove, { passive: false });
    this._window?.addEventListener('mouseup', this._onMouseUp, { passive: false });
    this._element.addEventListener('wheel', this._onWheel, { passive: false });
    this._element.addEventListener('click', this._onClick);
    this._element.addEventListener('dblclick', this._onDoubleClick);
    this._element.addEventListener('mousemove', this._onCrosshairMove);
    this._element.addEventListener('mouseleave', this._onCrosshairLeave);
    this._element.addEventListener('touchstart', this._onTouchStart, {
      passive: false,
    });
    this._element.addEventListener('touchmove', this._onTouchMove, {
      passive: false,
    });
    this._element.addEventListener('touchend', this._onTouchEnd);
    this._element.addEventListener('touchcancel', this._onTouchEnd);
    this._window?.addEventListener('blur', this._onWindowBlur);
    this._element.addEventListener('contextmenu', this._onContextMenu);
  }

  private _onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private _resetPrimaryDownState(eventForEnd?: MouseEvent): void {
    this._isMousePrimaryDown = false;
    if (this._axisDragMode !== null) {
      const mode = this._axisDragMode;
      this._axisDragMode = null;
      this._element.style.cursor = '';
      if (eventForEnd) {
        this._callbacks.onAxisDragEnd?.(mode, eventForEnd);
      }
    }
    if (this._isPanning) {
      this._isPanning = false;
      this._element.style.cursor = '';
      this._callbacks.onPanEnd();
    }
  }

  private _onMouseDown = (e: MouseEvent): void => {
    this.cancelMotion();
    // Accept only primary (left) mouse press.
    if (e.button !== 0) return;
    // Some environments can report buttons=0 on mousedown; treat that as unknown
    // instead of rejecting a valid primary down.
    if ((e.buttons & 1) !== 1 && e.buttons !== 0) return;

    // Guard against duplicated mousedown dispatches from one physical press,
    // but recover from stale "down" state if a mouseup was lost.
    if (this._isMousePrimaryDown) {
      const dt = e.timeStamp - this._lastMouseDownTs;
      const nearSamePoint =
        Math.abs(e.clientX - this._lastMouseDownX) <= 1 && Math.abs(e.clientY - this._lastMouseDownY) <= 1;
      if (dt >= 0 && dt < 40 && nearSamePoint) {
        return;
      }
      this._resetPrimaryDownState(e);
    }

    this._isMousePrimaryDown = true;
    this._lastMouseDownTs = e.timeStamp;
    this._lastMouseDownX = e.clientX;
    this._lastMouseDownY = e.clientY;

    const rect = this._element.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const mode = this._callbacks.getInteractionMode?.(x, y, e) ?? 'chart';
    if (mode === 'none') return;

    e.preventDefault();
    const consumed = this._callbacks.onMouseDown?.(x, y, e) === true;
    if (consumed) {
      this._isPanning = false;
      this._axisDragMode = null;
      return;
    }
    this._panStartX = e.clientX;
    this._panStartY = e.clientY;

    if (mode === 'priceAxis' || mode === 'timeAxis') {
      this._axisDragMode = mode;
      this._element.style.cursor = mode === 'priceAxis' ? 'ns-resize' : 'ew-resize';
      return;
    }

    if (!this._options.allowPan) return;
    this._isPanning = true;
    this._element.style.cursor = 'grabbing';
  };

  private _onMouseMove = (e: MouseEvent): boolean => {
    // Canvas moves are dispatched at the target before host handlers can stop
    // bubbling. The window listener is only needed for a drag outside it.
    if (this._processedMoves.has(e)) return false;
    this._processedMoves.add(e);
    const idle = !this._isMousePrimaryDown && this._axisDragMode === null && !this._isPanning;
    if (idle && !e.composedPath().includes(this._element)) return false;
    // Recover if primary button state was lost (e.g. mouseup outside app window).
    if (this._isMousePrimaryDown && (e.buttons & 1) !== 1) {
      this._resetPrimaryDownState(e);
    }

    const rect = this._element.getBoundingClientRect();
    if (this._callbacks.onMouseMove?.(e.clientX - rect.left, e.clientY - rect.top, e) === true) return true;

    if (this._axisDragMode !== null) {
      const dx = e.clientX - this._panStartX;
      const dy = e.clientY - this._panStartY;
      this._panStartX = e.clientX;
      this._panStartY = e.clientY;
      this._callbacks.onAxisDrag?.(this._axisDragMode, dx, dy, e);
      return false;
    }

    if (!this._isPanning) return false;

    const dx = e.clientX - this._panStartX;
    const dy = e.clientY - this._panStartY;
    this._panStartX = e.clientX;
    this._panStartY = e.clientY;
    this._callbacks.onPan(dx, dy, e);
    return false;
  };

  private _onMouseUp = (e: MouseEvent): void => {
    if (e.button !== 0) return;
    this._isMousePrimaryDown = false;
    const rect = this._element.getBoundingClientRect();
    this._callbacks.onMouseUp?.(e.clientX - rect.left, e.clientY - rect.top, e);

    if (this._axisDragMode !== null) {
      const mode = this._axisDragMode;
      this._axisDragMode = null;
      this._element.style.cursor = '';
      this._callbacks.onAxisDragEnd?.(mode, e);
      return;
    }

    if (!this._isPanning) return;
    this._isPanning = false;
    this._element.style.cursor = '';
    this._callbacks.onPanEnd();
  };

  private zoomAt(x: number, y: number, scale: number) {
    if (!this._callbacks.onZoomAt?.(x,y,scale)) this._callbacks.onZoom(x,scale);
  }

  private _onWheel = (e: WheelEvent): void => {
    const rect = this._element.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (this._callbacks.onWheel?.(x, y, e) === true) { e.preventDefault(); return; }
    if (!this._options.allowWheelZoom) return;
    const mode = this._callbacks.getInteractionMode?.(x, y, e) ?? 'chart';
    if (mode === 'none') return;
    e.preventDefault();

    let scale = -(wheelZoomDelta(e) / 100) * this._options.zoomSpeed;
    if (this._options.invertWheel) scale = -scale;
    const gain = mode === 'priceAxis' ? 4 : 10;
    const delta = Math.log(Math.max(0.1, 1 + scale / gain));
    this.motion.push(mode, delta, increment => {
      const amount = gain * Math.expm1(increment);
      if ((mode === 'priceAxis' || mode === 'timeAxis') && this._callbacks.onAxisWheel)
        this._callbacks.onAxisWheel(mode, x, y, amount, e);
      else this.zoomAt(x,y,amount);
    });
  };

  private _onClick = (e: MouseEvent): void => {
    if (!this._callbacks.onClick) return;
    const rect = this._element.getBoundingClientRect();
    this._callbacks.onClick(e.clientX - rect.left, e.clientY - rect.top, e);
  };

  private _onDoubleClick = (e: MouseEvent): void => {
    this.cancelMotion();
    if (!this._callbacks.onDoubleClick) return;
    const rect = this._element.getBoundingClientRect();
    this._callbacks.onDoubleClick(e.clientX - rect.left, e.clientY - rect.top, e);
  };

  private _onCrosshairMove = (e: MouseEvent): void => {
    if (this._onMouseMove(e)) return;
    if (!this._callbacks.onCrosshairMove) return;
    const rect = this._element.getBoundingClientRect();
    this._callbacks.onCrosshairMove(e.clientX - rect.left, e.clientY - rect.top, e);
  };

  private _onCrosshairLeave = (e: MouseEvent): void => {
    this._callbacks.onCrosshairLeave?.(e);
  };

  private _onTouchStart = (e: TouchEvent): void => {
    this.cancelMotion();
    if (e.touches.length === 1 && this._options.allowPan) {
      e.preventDefault();
      this._isPanning = true;
      this._panStartX = requiredAt(e.touches, 0).clientX;
      this._panStartY = requiredAt(e.touches, 0).clientY;
      return;
    }

    if (e.touches.length === 2 && this._options.allowPinchZoom) {
      this._isPanning = false;
      this._initialPinchDistance = this._touchDistance(e.touches);
      e.preventDefault();
    }
  };

  private _onTouchMove = (e: TouchEvent): void => {
    if (e.touches.length === 1 && this._isPanning && this._options.allowPan) {
      e.preventDefault();
      const dx = requiredAt(e.touches, 0).clientX - this._panStartX;
      const dy = requiredAt(e.touches, 0).clientY - this._panStartY;
      this._panStartX = requiredAt(e.touches, 0).clientX;
      this._panStartY = requiredAt(e.touches, 0).clientY;
      this._callbacks.onPan(dx, dy, e);
      return;
    }

    if (e.touches.length === 2 && this._initialPinchDistance !== null && this._options.allowPinchZoom) {
      const dist = this._touchDistance(e.touches);
      e.preventDefault();
      const scale = (dist - this._initialPinchDistance) * 0.05 * this._options.zoomSpeed;
      this._initialPinchDistance = dist;
      const a = requiredAt(e.touches, 0), b = requiredAt(e.touches, 1);
      const rect = this._element.getBoundingClientRect();
      this.zoomAt((a.clientX + b.clientX)/2 - rect.left, (a.clientY + b.clientY)/2 - rect.top, scale);
    }
  };

  private _onTouchEnd = (): void => {
    const wasPanning = this._isPanning;
    this._isMousePrimaryDown = false;
    this._isPanning = false;
    this._axisDragMode = null;
    this._initialPinchDistance = null;
    this._element.style.cursor = '';
    if (wasPanning) {
      this._callbacks.onPanEnd();
    }
  };

  private _onWindowBlur = (): void => {
    this.cancelMotion();
    const wasPanning = this._isPanning;
    this._isMousePrimaryDown = false;
    this._isPanning = false;
    this._axisDragMode = null;
    this._element.style.cursor = '';
    if (wasPanning) {
      this._callbacks.onPanEnd();
    }
  };

  private _touchDistance(touches: TouchList): number {
    const dx = requiredAt(touches, 0).clientX - requiredAt(touches, 1).clientX;
    const dy = requiredAt(touches, 0).clientY - requiredAt(touches, 1).clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

}
