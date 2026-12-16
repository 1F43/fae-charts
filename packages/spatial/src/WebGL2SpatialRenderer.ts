/** Draws 3D chart marks through WebGL2 using the spatial model and camera transforms. */

import { getChartPixelSize, linkProgram, ChartColorScale, RenderColors } from '@fae-suite/charts-core';
import type { SpatialChartModel } from './SpatialChartModel.js';
import type { SpatialChartStyle } from './SpatialChartTypes.js';

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec3 a_position;
in vec4 a_color;
uniform mat4 u_matrix;
uniform float u_pointSize;
out vec4 v_color;
void main() {
  gl_Position = u_matrix * vec4(a_position, 1.0);
  gl_PointSize = u_pointSize;
  v_color = a_color;
}`;

const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec4 v_color;
out vec4 outColor;
void main() {
  vec2 delta = gl_PointCoord - vec2(0.5);
  float distanceToCenter = length(delta);
  if (distanceToCenter > 0.5) discard;
  float edge = 1.0 - smoothstep(0.42, 0.5, distanceToCenter);
  outColor = vec4(v_color.rgb, v_color.a * edge);
}`;

export interface WebGL2SpatialRendererOptions {
  /** Hosts should invalidate an idle surface after restoration. */
  onContextChange?: (state: 'lost' | 'restored' | 'unavailable') => void;
  onError?: (error: unknown) => void;
}

/** One-program, one-draw-call scatter renderer with retained GPU buffers. */
export class WebGL2SpatialRenderer {
  private uploadedModel = new WeakSet<SpatialChartModel>();
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vertexArray: WebGLVertexArrayObject | null = null;
  private positionBuffer: WebGLBuffer | null = null;
  private colorBuffer: WebGLBuffer | null = null;
  private matrixLocation: WebGLUniformLocation | null = null;
  private pointSizeLocation: WebGLUniformLocation | null = null;
  private uploadedRevision = -1;
  private colors?: RenderColors;
  private ramp?: ChartColorScale;
  private uploadedStyle: SpatialChartStyle | null = null;
  private positionBytes = 0;
  private colorBytes = 0;
  private colorData = new Float32Array(0);
  private contextLost = false;

  public constructor(private readonly options: WebGL2SpatialRendererOptions = {}) {}

  public attach(canvas: HTMLCanvasElement): boolean {
    // Keep the loss/restoration listeners attached while the browser recovers.
    if (this.gl?.canvas === canvas) return !this.contextLost;
    this.dispose();
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: true,
      powerPreference: 'high-performance',
      // This is a retained chart, not a continuously animating game loop.
      // Chromium may discard a non-preserved buffer immediately after it is
      // composited, leaving a sparsely rendered chart blank on the next page
      // composition. Retaining it avoids an otherwise permanent render loop.
      preserveDrawingBuffer: true,
    });
    if (!gl) return false;
    this.gl = gl;
    try {
      this.program = linkProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
      this.vertexArray = gl.createVertexArray();
      this.positionBuffer = gl.createBuffer();
      this.colorBuffer = gl.createBuffer();
      if (!this.vertexArray || !this.positionBuffer || !this.colorBuffer) {
        throw new Error('Unable to allocate WebGL scatter buffers.');
      }
      this.matrixLocation = gl.getUniformLocation(this.program, 'u_matrix');
      this.pointSizeLocation = gl.getUniformLocation(this.program, 'u_pointSize');
      const positionLocation = gl.getAttribLocation(this.program, 'a_position');
      const colorLocation = gl.getAttribLocation(this.program, 'a_color');
      gl.bindVertexArray(this.vertexArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
      gl.enableVertexAttribArray(positionLocation);
      gl.vertexAttribPointer(positionLocation, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
      gl.enableVertexAttribArray(colorLocation);
      gl.vertexAttribPointer(colorLocation, 4, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      canvas.addEventListener('webglcontextlost', this.handleContextLost);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
      return true;
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  public render(model: SpatialChartModel, style: SpatialChartStyle, width: number, height: number): boolean {
    const gl = this.gl;
    if (!gl || !this.program || !this.vertexArray || this.contextLost) return false;
    const pixels = getChartPixelSize(width, height);
    const canvas = gl.canvas as HTMLCanvasElement;
    if (canvas.width !== pixels.width || canvas.height !== pixels.height) {
      canvas.width = pixels.width;
      canvas.height = pixels.height;
    }
    model.updateProjection(width, height);
    const revision = model.getRevision();
    const sameModel = this.uploadedModel.has(model);
    const dataChanged = !sameModel || revision !== this.uploadedRevision;
    const changes = sameModel
      ? model.getPositionChanges(this.uploadedRevision)
      : { from: 0, to: model.getPoints().length };
    if (dataChanged) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
      const positions = model.getPositions();
      if (positions.byteLength === this.positionBytes)
        gl.bufferSubData(gl.ARRAY_BUFFER, changes.from * 3 * 4, positions.subarray(changes.from * 3, changes.to * 3));
      else {
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
        this.positionBytes = positions.byteLength;
      }
    }
    if (!this.colors || style !== this.uploadedStyle) {
      this.colors = new RenderColors(canvas.ownerDocument, canvas);
      this.ramp = new ChartColorScale({ min: -1, max: 1, colors: style.pointColors.length ? style.pointColors : [style.hoverColor] },
        color => this.colors!.resolve(color));
    }
    if (dataChanged || style !== this.uploadedStyle)
      this.uploadColors(
        model,
        style !== this.uploadedStyle ? { from: 0, to: model.getPoints().length } : changes,
      );
    this.uploadedRevision = revision;
    if (!sameModel) this.uploadedModel = new WeakSet([model]);
    this.uploadedStyle = style;
    gl.viewport(0, 0, pixels.width, pixels.height);
    const background = this.colors.parse(style.backgroundColor);
    gl.clearColor(background[0] / 255, background[1] / 255, background[2] / 255, background[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.matrixLocation, false, model.getMatrix());
    gl.bindVertexArray(this.vertexArray);
    for (const range of model.getPointSizeRanges()) {
      gl.uniform1f(this.pointSizeLocation, range.size * pixels.scale);
      gl.drawArrays(gl.POINTS, range.offset, range.length);
    }
    gl.bindVertexArray(null);
    return true;
  }

  private uploadColors(model: SpatialChartModel, range: { from: number; to: number }): void {
    const gl = this.gl;
    if (!gl || !this.colorBuffer || !this.colors) return;
    const requiredLength = model.getPoints().length * 4;
    if (this.colorData.length !== requiredLength) {
      this.colorData = new Float32Array(requiredLength);
      range = { from: 0, to: requiredLength / 4 };
    }
    const colors = this.colorData;
    for (let index = range.from; index < range.to; index += 1) {
      const [r, g, b, a] = this.colors.parse(model.getPointColor(index, this.ramp));
      colors[index * 4] = r / 255;
      colors[index * 4 + 1] = g / 255;
      colors[index * 4 + 2] = b / 255;
      colors[index * 4 + 3] = a;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.colorBuffer);
    if (colors.byteLength === this.colorBytes)
      gl.bufferSubData(gl.ARRAY_BUFFER, range.from * 4 * 4, colors.subarray(range.from * 4, range.to * 4));
    else {
      gl.bufferData(gl.ARRAY_BUFFER, colors, gl.DYNAMIC_DRAW);
      this.colorBytes = colors.byteLength;
    }
  }

  public dispose(): void {
    const gl = this.gl;
    if (gl) {
      const canvas = gl.canvas as HTMLCanvasElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      // Context loss already invalidated these handles.
      if (!this.contextLost) {
        if (this.positionBuffer) gl.deleteBuffer(this.positionBuffer);
        if (this.colorBuffer) gl.deleteBuffer(this.colorBuffer);
        if (this.vertexArray) gl.deleteVertexArray(this.vertexArray);
        if (this.program) gl.deleteProgram(this.program);
      }
    }
    this.gl = null;
    this.program = null;
    this.vertexArray = null;
    this.positionBuffer = null;
    this.colorBuffer = null;
    this.matrixLocation = null;
    this.pointSizeLocation = null;
    this.uploadedRevision = -1;
    this.uploadedStyle = null;
    this.colors = undefined;
    this.ramp = undefined;
    this.positionBytes = 0;
    this.colorBytes = 0;
    this.colorData = new Float32Array(0);
    this.contextLost = false;
  }

  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.notifyContextChange('lost');
  };

  private readonly handleContextRestored = () => {
    const canvas = this.gl?.canvas as HTMLCanvasElement | undefined;
    if (!canvas) return;
    this.dispose();
    try {
      const restored = this.attach(canvas);
      this.notifyContextChange(restored ? 'restored' : 'unavailable');
    } catch (error) {
      this.notifyContextChange('unavailable');
      this.reportError(error);
    }
  };

  private notifyContextChange(state: 'lost' | 'restored' | 'unavailable'): void {
    try {
      this.options.onContextChange?.(state);
    } catch (error) {
      this.reportError(error);
    }
  }

  private reportError(error: unknown): void {
    try {
      if (this.options.onError) this.options.onError(error);
      else console.error('[WebGL2SpatialRenderer] Context recovery callback or resource creation failed.', error);
    } catch {
      /* A host reporter must not change the renderer's recovery state. */
    }
  }
}
