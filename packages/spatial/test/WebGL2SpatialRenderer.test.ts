/** Checks that web gl2 spatial renderer uploads only corrected spans and includes multiple updates between manual frames. */

import { describe, expect, it, vi } from 'vitest';
import { SpatialChartModel } from '@fae-suite/charts-spatial';
import { WebGL2SpatialRenderer } from '@fae-suite/charts-spatial';
import type { SpatialChartOptions } from '@fae-suite/charts-spatial';

const options: SpatialChartOptions = {
  series: [{ id: 'points', name: 'Points', type: 'scatter', data: [{ x: 1, y: 2, z: 3 }] }],
  style: {
    backgroundColor: '#ffffff',
    gridColor: '#dddddd',
    axisColor: '#cccccc',
    textColor: '#222222',
    textMutedColor: '#666666',
    pointColors: ['#3388ff'],
    hoverColor: '#aa44ff',
    fontSize: 12,
  },
};

function fixture() {
  const canvas = document.createElement('canvas');
  const gl: Record<string, any> = { canvas };
  for (const name of ['createShader', 'createProgram', 'createVertexArray', 'createBuffer', 'getUniformLocation']) {
    gl[name] = vi.fn(() => ({}));
  }
  for (const name of [
    'shaderSource',
    'compileShader',
    'deleteShader',
    'attachShader',
    'linkProgram',
    'deleteProgram',
    'bindVertexArray',
    'bindBuffer',
    'enableVertexAttribArray',
    'vertexAttribPointer',
    'deleteBuffer',
    'deleteVertexArray',
    'bufferData',
    'bufferSubData',
    'viewport',
    'clearColor',
    'clear',
    'enable',
    'depthFunc',
    'blendFunc',
    'useProgram',
    'uniformMatrix4fv',
    'uniform1f',
    'drawArrays',
  ])
    gl[name] = vi.fn();
  gl.getShaderParameter = vi.fn(() => true);
  gl.getProgramParameter = vi.fn(() => true);
  gl.getAttribLocation = vi.fn(() => 0);
  gl.getShaderInfoLog = vi.fn(() => 'shader failure');
  gl.getProgramInfoLog = vi.fn(() => 'link failure');
  const getContext = vi.spyOn(canvas, 'getContext').mockReturnValue(gl as WebGL2RenderingContext);
  return { canvas, gl, getContext };
}

describe('WebGL2SpatialRenderer ownership and recovery', () => {
  it('uploads only corrected spans and includes multiple updates between manual frames', () => {
    const { canvas, gl } = fixture();
    const model = new SpatialChartModel({
      ...options,
      xAxis: { min: 0, max: 100 },
      yAxis: { min: 0, max: 100 },
      zAxis: { min: 0, max: 100 },
      series: [{ ...options.series[0], data: Array.from({ length: 100 }, (_, i) => ({ x: i, y: i, z: i })) }],
    });
    const renderer = new WebGL2SpatialRenderer();
    renderer.attach(canvas);
    renderer.render(model, options.style, 400, 200);
    gl.bufferSubData.mockClear();
    model.updateSeriesRange('points', 40, [{ x: 41, y: 50, z: 60 }]);
    model.updateSeriesRange('points', 42, [{ x: 42, y: 51, z: 61 }]);
    renderer.render(model, options.style, 400, 200);
    expect(gl.bufferSubData.mock.calls[0][1]).toBe(40 * 3 * 4);
    expect(gl.bufferSubData.mock.calls[0][2]).toHaveLength(3 * 3);
    expect(gl.bufferSubData.mock.calls[1][1]).toBe(40 * 4 * 4);
    expect(gl.bufferSubData.mock.calls[1][2]).toHaveLength(3 * 4);
    renderer.dispose();
    model.dispose();
  });
  it('keeps restored resources usable even if host notifications and error reporting throw', () => {
    const { canvas } = fixture();
    const renderer = new WebGL2SpatialRenderer({
      onContextChange: () => {
        throw new Error('host callback');
      },
      onError: () => {
        throw new Error('host reporter');
      },
    });
    renderer.attach(canvas);
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(renderer.render(new SpatialChartModel(options), options.style, 400, 200)).toBe(true);
    renderer.dispose();
  });

  it('keeps the lost context attached, notifies the host, and uploads fresh resources on restoration', () => {
    const { canvas, gl, getContext } = fixture();
    const change = vi.fn();
    const renderer = new WebGL2SpatialRenderer({ onContextChange: change });
    const model = new SpatialChartModel(options);
    expect(renderer.attach(canvas)).toBe(true);
    expect(renderer.render(model, options.style, 400, 200)).toBe(true);
    const loss = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(loss);
    expect(loss.defaultPrevented).toBe(true);
    expect(change).toHaveBeenLastCalledWith('lost');
    expect(renderer.attach(canvas)).toBe(false);
    expect(renderer.render(model, options.style, 400, 200)).toBe(false);
    expect(getContext).toHaveBeenCalledOnce();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(change).toHaveBeenLastCalledWith('restored');
    expect(gl.deleteBuffer).not.toHaveBeenCalled();
    expect(gl.deleteVertexArray).not.toHaveBeenCalled();
    expect(gl.deleteProgram).not.toHaveBeenCalled();
    expect(renderer.render(model, options.style, 400, 200)).toBe(true);
    expect(gl.bufferData).toHaveBeenCalledTimes(4);
    expect(gl.drawArrays).toHaveBeenCalledTimes(2);
    renderer.dispose();
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
    const count = change.mock.calls.length;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(change).toHaveBeenCalledTimes(count);
  });

  it('releases partial allocations and allows a later attach after allocation failure', () => {
    const { canvas, gl } = fixture();
    gl.createBuffer.mockReturnValueOnce({}).mockReturnValueOnce(null);
    const renderer = new WebGL2SpatialRenderer();
    expect(() => renderer.attach(canvas)).toThrow('Unable to allocate WebGL scatter buffers');
    expect(gl.deleteBuffer).toHaveBeenCalledOnce();
    expect(gl.deleteVertexArray).toHaveBeenCalledOnce();
    expect(gl.deleteProgram).toHaveBeenCalledOnce();
    expect(renderer.attach(canvas)).toBe(true);
    renderer.dispose();
    renderer.dispose();
    expect(gl.deleteProgram).toHaveBeenCalledTimes(2);
  });

  it('deletes the already compiled vertex shader when fragment compilation fails', () => {
    const { canvas, gl } = fixture();
    gl.getShaderParameter.mockReturnValueOnce(true).mockReturnValueOnce(false);
    const renderer = new WebGL2SpatialRenderer();
    expect(() => renderer.attach(canvas)).toThrow('shader failure');
    expect(gl.deleteShader).toHaveBeenCalledTimes(2);
    expect(gl.createProgram).not.toHaveBeenCalled();
  });

  it('reports a failed restoration so hosts can keep a fallback visible', () => {
    const { canvas, gl } = fixture();
    const change = vi.fn();
    const error = vi.fn();
    const renderer = new WebGL2SpatialRenderer({ onContextChange: change, onError: error });
    renderer.attach(canvas);
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    gl.createProgram.mockReturnValueOnce(null);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(change).toHaveBeenLastCalledWith('unavailable');
    expect(error).toHaveBeenCalledWith(expect.any(Error));
    expect(gl.deleteShader).toHaveBeenCalledTimes(4);
    renderer.dispose();
  });
});

it('draws a separate sized range for each nonempty series', () => {
  const { canvas, gl } = fixture();
  const first = options.series[0]!;
  const model = new SpatialChartModel({ ...options,
    series: [{ ...first, pointSize: 4 }, { ...first, id: 'b', pointSize: 12 }] });
  const renderer = new WebGL2SpatialRenderer();
  renderer.attach(canvas);
  renderer.render(model, options.style, 400, 200);
  expect(gl.drawArrays.mock.calls.map(call => call.slice(1))).toEqual([[0, 1], [1, 1]]);
  expect(gl.uniform1f.mock.calls[1][1]).toBe(gl.uniform1f.mock.calls[0][1] * 3);
  renderer.dispose();
  model.dispose();
});
