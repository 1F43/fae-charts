/** Checks that render graph separates backgrounds from content without consuming pending content invalidation. */

import { describe, expect, it, vi } from 'vitest';
import { RenderGraph, RenderInvalidation } from '@fae-suite/charts-core';

describe('RenderGraph', () => {
  it('separates backgrounds from content without consuming pending content invalidation', () => {
    const graph = new RenderGraph();
    const order: string[] = [];
    const frame = { width: 100, height: 50, pixelRatio: 1, renderContext: {} as any };
    graph.add({ id: 'overlay', plane: 'base', zIndex: -100, render: () => order.push('overlay') });
    graph.add({ id: 'field', plane: 'base', phase: 'background', render: () => order.push('field') });
    graph.render('base', frame, 'background');
    expect(order).toEqual(['field']);
    expect(graph.consumeInvalidation('base')).toBe(RenderInvalidation.All);
    order.push('host-series');
    graph.render('base', frame);
    expect(order).toEqual(['field', 'host-series', 'overlay']);
  });

  it('orders logical layers while leaving physical surfaces to the chart', () => {
    const graph = new RenderGraph();
    const order: string[] = [];
    graph.add({ id: 'top', plane: 'base', zIndex: 20, render: () => order.push('top') });
    graph.add({ id: 'bottom', plane: 'base', zIndex: 10, render: () => order.push('bottom') });
    graph.add({ id: 'cursor', plane: 'interaction', render: () => order.push('cursor') });
    const context = {} as any;

    graph.render('base', { width: 100, height: 50, pixelRatio: 1, renderContext: context });

    expect(order).toEqual(['bottom', 'top']);
    expect(graph.consumeInvalidation('base')).toBe(RenderInvalidation.None);
    expect(graph.consumeInvalidation('interaction')).toBe(RenderInvalidation.All);
  });

  it('isolates a failing layer so later layers still paint with a restored state', () => {
    const graph = new RenderGraph();
    const calls: string[] = [];
    const context = { save: () => calls.push('save'), restore: () => calls.push('restore') } as any;
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    graph.add({ id: 'broken', plane: 'base', zIndex: 1, render: () => { calls.push('broken'); throw new Error('paint failed'); } });
    graph.add({ id: 'labels', plane: 'base', zIndex: 2, render: () => calls.push('labels') });
    graph.render('base', { width: 100, height: 50, pixelRatio: 1, renderContext: context });
    expect(calls).toEqual(['save', 'broken', 'restore', 'save', 'labels', 'restore']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it('disposes a removed layer exactly once', () => {
    const graph = new RenderGraph();
    const dispose = vi.fn();
    const remove = graph.add({ id: 'plot', plane: 'base', render: vi.fn(), dispose });

    remove();
    graph.dispose();

    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
