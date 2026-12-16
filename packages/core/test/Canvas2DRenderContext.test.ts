/** Checks that canvas2 d render context rounds zoom and brush previews using theme overrides while keeping the exact drag bounds. */

import { describe, expect, it, vi } from 'vitest';
import { Canvas2DRenderContext } from '../src/canvas/Canvas2DRenderContext';
import { mountModelCanvas } from '../src/canvas/mountModelCanvas';
import { attachChartInteractionTools } from '../src/interaction/interactionTools';
import { LineStyle, type RenderContext } from '../src/rendering/RenderContext.js';

function makeNativeContext() {
  const gradient = { addColorStop: vi.fn() } as unknown as CanvasGradient;
  return {
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arcTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    fillText: vi.fn(),
    clip: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    measureText: vi.fn(() => ({ width: 24, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 2 })),
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    textAlign: 'start',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

describe('Canvas2DRenderContext', () => {
  it('shares one hover repaint per frame with an animated data update', () => {
    const frames = new Map<number, FrameRequestCallback>();
    let id = 0, now = 0;
    vi.spyOn(window.performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
      frames.set(++id, callback);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(key => { frames.delete(key); });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(makeNativeContext());
    function advance() {
      now += 16;
      for (const [key, callback] of [...frames]) if (frames.delete(key)) callback(now);
    }
    const host = document.body.appendChild(document.createElement('div'));
    const renderInteraction = vi.fn(() => true);
    const renderUpdate = vi.fn();
    const options = { tooltip: false as const };
    const chart = mountModelCanvas(host, options, {
      setOptions() {}, dispose() {}, subscribeCrosshair: () => () => {},
      setPointer: () => true, clearPointer: () => true, renderInteraction,
      prepareUpdate(tween) {
        tween.number(1, 2, () => {});
        return renderUpdate;
      },
    }, () => {}, () => ({ label: 'Values' }));
    try {
      Object.defineProperties(host.firstElementChild!, { clientWidth: { value: 400 }, clientHeight: { value: 200 } });
      advance();
      host.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointermove'));
      chart.setOptions(options);
      advance();
      renderInteraction.mockClear();
      renderUpdate.mockClear();
      advance();
      expect(renderUpdate).toHaveBeenCalledOnce();
      expect(renderInteraction).toHaveBeenCalledOnce();
    } finally {
      chart.dispose();
      host.remove();
      vi.restoreAllMocks();
    }
    expect(frames.size).toBe(0);
  });

  it('rounds zoom and brush previews using theme overrides while keeping the exact drag bounds', async () => {
    const native = makeNativeContext();
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(native);
    const host = document.body.appendChild(document.createElement('div'));
    Object.defineProperties(host, { clientWidth: { value: 240 }, clientHeight: { value: 150 } });
    host.style.setProperty('--corner-radius', '8px');
    host.style.setProperty('--chart-mark-radius', '0px');
    const zoom = vi.fn(), visit = vi.fn();
    const tools = attachChartInteractionTools(host, {
      bounds: () => ({ left: 0, top: 0, right: 240, bottom: 150 }), zoom, visit,
    });
    const pointer = (event: string, x: number, y: number) => host.dispatchEvent(new PointerEvent(event, {
      pointerId: 1, isPrimary: true, button: 0, clientX: x, clientY: y,
    }));
    const frame = () => new Promise(resolve => window.requestAnimationFrame(resolve));
    try {
      tools.setMode('box-zoom');
      pointer('pointerdown', 110, 80);
      pointer('pointermove', 10, 20);
      await frame();
      expect(native.roundRect).toHaveBeenLastCalledWith(10, 20, 100, 60, 8);
      pointer('pointerup', 10, 20);
      expect(zoom).toHaveBeenCalledWith({ left: 10, right: 110, top: 20, bottom: 80 });

      host.style.setProperty('--chart-mark-radius', '5px');
      host.style.setProperty('--chart-gesture-radius', '12px');
      tools.setMode('brush');
      pointer('pointerdown', 10, 20);
      pointer('pointermove', 110, 80);
      await frame();
      expect(native.roundRect).toHaveBeenLastCalledWith(10, 20, 100, 60, 12);
      pointer('pointermove', 110, 26);
      await frame();
      expect(native.roundRect).toHaveBeenLastCalledWith(10, 20, 100, 6, 3);
      pointer('pointerup', 110, 26);
      const changed = vi.fn();
      tools.subscribeSelection(changed);
      const point = { seriesId: 'revenue', dataIndex: 2, datum: 42 };
      tools.setSelection([point]);
      tools.setSelection([{ ...point }]);
      expect(changed).toHaveBeenCalledTimes(1);
      expect(tools.getSelection()).toEqual([point]);
      tools.clearSelection();
      expect(changed).toHaveBeenLastCalledWith([]);
      expect(visit).toHaveBeenCalledWith({ left: 10, right: 110, top: 20, bottom: 26 }, expect.any(Function));
    } finally {
      tools.dispose();
      host.remove();
      getContext.mockRestore();
    }
  });

  it('switches every stroke primitive back to solid and preserves legacy grid patterns', () => {
    const native = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(native);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    const primitives = [
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawLine(0, 0, 60, 0, { color: 'red', strokeWidth: 3, lineStyle }),
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawRect(0, 0, 60, 20, { strokeColor: 'red', lineStyle }),
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawRoundedRect(0, 0, 60, 20, { strokeColor: 'red', radius: 4, lineStyle }),
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawCircle(30, 30, 20, { strokeColor: 'red', lineStyle }),
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawArc(0, 0, 60, 20, 0, Math.PI, { strokeColor: 'red', lineStyle }),
      (rc: RenderContext, lineStyle?: LineStyle) => rc.drawPath([{ x: 0, y: 0 }, { x: 60, y: 20 }], { strokeColor: 'red', lineStyle }),
    ];
    context.render(100, 100, rc => {
      for (const draw of primitives) {
        draw(rc, LineStyle.Dash);
        expect(native.setLineDash).toHaveBeenLastCalledWith([8, 8]);
        expect(native.lineCap).toBe('butt');
        draw(rc);
        expect(native.setLineDash).toHaveBeenLastCalledWith([]);
        draw(rc, LineStyle.Dot);
        expect(native.setLineDash).toHaveBeenLastCalledWith([2, 5]);
        draw(rc, LineStyle.Solid);
        expect(native.setLineDash).toHaveBeenLastCalledWith([]);
      }
      rc.drawLine(0, 0, 60, 0, { color: 'gray', dash: [2, 2] });
      expect(native.setLineDash).toHaveBeenLastCalledWith([2, 2]);
      expect(native.lineCap).toBe('round');
      rc.drawLine(0, 0, 60, 0, { color: 'gray', dash: [2, 2], lineStyle: LineStyle.Solid });
      expect(native.setLineDash).toHaveBeenLastCalledWith([]);
    });
    context.dispose();
  });

  it('measures and draws semibold text with a separate cached font from regular text', () => {
    document.body.style.setProperty('--chart-font-family', "'JetBrains Mono', monospace");
    const native = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(native);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    const regular = context.getFont(14);
    const semibold = context.getFont(14, 600);
    expect(semibold).not.toBe(regular);
    expect(context.getFont(14, 600)).toBe(semibold);
    vi.mocked(native.measureText).mockImplementation(() => {
      expect(native.font).toMatch(/^600 14px /);
      return { width: 60 } as TextMetrics;
    });
    context.render(200, 100, drawing => {
      expect(drawing.measureText('EURUSD', 14, semibold)).toBe(60);
      drawing.drawText('EURUSD', 10, 20, { color: 'black', font: semibold });
    });
    expect(native.font).toMatch(/^600 14px /);
    expect(regular.css).toMatch(/^400 14px /);
    context.dispose();
  });

  it('defaults to normal alpha compositing', () => {
    const canvas = document.createElement('canvas');
    const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(makeNativeContext());
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    context.render(100, 50, drawing => drawing.clear('transparent'));
    expect(getContext).toHaveBeenCalledWith('2d', { alpha: true, desynchronized: false });
    context.dispose();
  });

  it('implements the same primitive contract without CanvasKit', () => {
    document.body.style.setProperty('--chart-font-family', "'JetBrains Mono', monospace");
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);

    const rendered = context.render(320, 180, (drawing) => {
      drawing.clear('#101010');
      drawing.drawRect(1, 2, 10, 20, { fillColor: '#ffffff' });
      drawing.drawLine(0, 0, 5, 5, { color: '#ff0000', dash: [2, 2] });
      drawing.drawText('price', 10, 12, { color: '#ffffff', fontSize: 11 });
    });

    expect(rendered).toBe(true);
    expect(nativeContext.fillRect).toHaveBeenCalled();
    expect(nativeContext.stroke).toHaveBeenCalled();
    expect(nativeContext.fillText).toHaveBeenCalledWith('price', 10, 12);
    expect(nativeContext.font).toContain('JetBrains Mono');
    expect(context.backendId).toBe('canvas2d');
    context.dispose();
  });

  it('maps top text coordinates to an alphabetic baseline using font metrics', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);

    context.render(100, 50, (drawing) => {
      drawing.drawText('10.25', 4, 7, { color: '#fff', fontSize: 11, baseline: 'top' });
    });

    expect(nativeContext.textBaseline).toBe('alphabetic');
    expect(nativeContext.fillText).toHaveBeenCalledWith('10.25', 4, 16);
  });

  it('clears transparent layers instead of painting transparent pixels over old content', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    context.render(100, 50, (drawing) => drawing.clear('rgba(0,0,0,0)'));

    expect(nativeContext.clearRect).toHaveBeenCalledWith(0, 0, 100, 50);
    expect(nativeContext.fillRect).not.toHaveBeenCalled();
    context.dispose();
  });

  it('keeps a literal transparent clear fully alpha-transparent', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    context.render(100, 50, (drawing) => drawing.clear('transparent'));

    expect(nativeContext.clearRect).toHaveBeenCalledWith(0, 0, 100, 50);
    expect(nativeContext.fillRect).not.toHaveBeenCalled();
    context.dispose();
  });

  it('clears the entire backing canvas outside a scaled render frame', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    context.render(320, 180, drawing => drawing.drawLine(300, 0, 300, 180, { color: '#ffffff' }));
    vi.mocked(nativeContext.clearRect).mockClear();
    vi.mocked(nativeContext.setTransform).mockClear();
    context.clear('transparent');
    expect(nativeContext.setTransform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 0);
    expect(nativeContext.clearRect).toHaveBeenCalledWith(0, 0, canvas.width, canvas.height);
    expect(nativeContext.fillRect).not.toHaveBeenCalled();
    context.dispose();
  });

  it('starts every frame with a transparent backing store', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);

    context.render(100, 50, () => {});

    expect(nativeContext.clearRect).toHaveBeenCalledWith(0, 0, 100, 50);
    expect(nativeContext.fillRect).not.toHaveBeenCalled();
    context.dispose();
  });

  it('can disable desynchronized mode for alpha-composited overlays', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext(false);
    context.attachCanvas(canvas);

    context.render(100, 50, () => {});

    expect(getContext).toHaveBeenCalledWith('2d', { alpha: true, desynchronized: false });
    context.dispose();
  });

  it('does not repeat unchanged native drawing state within a frame', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);

    context.render(100, 50, (drawing) => {
      drawing.drawLine(0, 0, 10, 10, { color: '#fff', dash: [2, 2] });
      drawing.drawLine(10, 10, 20, 20, { color: '#fff', dash: [2, 2] });
      drawing.drawText('a', 1, 10, { color: '#fff', fontSize: 11 });
      drawing.drawText('b', 10, 10, { color: '#fff', fontSize: 11 });
    });

    expect(nativeContext.setLineDash).toHaveBeenCalledTimes(1);
    expect(nativeContext.measureText).not.toHaveBeenCalled();
    context.dispose();
  });

  it('creates and reuses bounded native gradients for equivalent fills', () => {
    const nativeContext = makeNativeContext();
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getContext').mockReturnValue(nativeContext);
    const context = new Canvas2DRenderContext();
    context.attachCanvas(canvas);
    const fill = {
      kind: 'linear-gradient' as const,
      coordinates: 'relative' as const,
      x0: 0,
      y0: 0,
      x1: 0,
      y1: 1,
      stops: [{ offset: 0, color: '#fff' }, { offset: 1, color: 'transparent' }],
    };

    context.render(100, 50, (drawing) => {
      drawing.drawRect(0, 0, 100, 50, { fillColor: fill });
      drawing.drawRect(0, 0, 100, 50, { fillColor: fill });
    });

    expect(nativeContext.createLinearGradient).toHaveBeenCalledTimes(1);
    context.dispose();
  });
});
