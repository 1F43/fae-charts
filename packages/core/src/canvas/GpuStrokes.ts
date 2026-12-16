/** Connects colors, stroke runs, and WEBGL program for GPU strokes. */

import type { RenderColors } from '../rendering/colors.js';
import type { StrokePath } from './strokeRuns.js';
import { linkProgram } from './webglProgram.js';
import { segmentsPerRow, strokeVertex, strokeFragment } from './strokeShaders.js';

export class GpuStrokes {
  private static readonly byDocument = new WeakMap<Document, GpuStrokes>();
  private users = 0;

  static acquire(doc: Document): GpuStrokes {
    let instance = this.byDocument.get(doc);
    if (!instance) {
      instance = new GpuStrokes(doc);
      this.byDocument.set(doc, instance);
    }
    instance.users++;
    return instance;
  }

  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly segments: WebGLTexture;
  private readonly viewport: WebGLUniformLocation | null;
  private readonly scale: WebGLUniformLocation | null;
  private vertices = new Float32Array(0);

  private constructor(doc: Document) {
    this.canvas = doc.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { alpha:true, premultipliedAlpha:true, antialias:false,
      depth:false, stencil:false, preserveDrawingBuffer:false });
    if (!gl) throw new Error('WebGL 2 is unavailable.');
    this.gl = gl;
    const program = linkProgram(gl, strokeVertex, strokeFragment);
    try {
      gl.useProgram(program);
      const segments = gl.createTexture();
      if (!segments) throw new Error('Unable to allocate the line texture.');
      this.segments = segments;
      gl.bindTexture(gl.TEXTURE_2D, segments);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.viewport = gl.getUniformLocation(program, 'viewport');
      this.scale = gl.getUniformLocation(program, 'scale');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.program = program;
    } catch (error) {
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      throw error;
    }
  }

  draw(context: CanvasRenderingContext2D, paths: StrokePath[], colors: RenderColors, count: number): boolean {
    const gl = this.gl, { width, height } = context.canvas;
    if (gl.isContextLost() || !width || !height) return false;
    const matrix = context.getTransform();
    if (matrix.a <= 0 || matrix.a !== matrix.d || matrix.b || matrix.c || matrix.e || matrix.f) return false;
    if (count > 131072) return false;
    if (this.vertices.length < count * 8) {
      const rows = 2 ** Math.ceil(Math.log2(Math.max(1, count / segmentsPerRow)));
      this.vertices = new Float32Array(rows * segmentsPerRow * 8);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, segmentsPerRow * 2, rows, 0, gl.RGBA, gl.FLOAT, null);
    }
    let i = 0;
    for (const {points, options} of paths) {
      const [r,g,b] = colors.parse(colors.resolve(options.strokeColor!));
      const radius = (options.strokeWidth ?? 1) / 2;
      for (let j = 1; j < points.length; j++) {
        const a = points[j-1]!, end = points[j]!;
        this.vertices[i++] = a.x; this.vertices[i++] = a.y;
        this.vertices[i++] = end.x; this.vertices[i++] = end.y;
        this.vertices[i++] = r / 255; this.vertices[i++] = g / 255;
        this.vertices[i++] = b / 255; this.vertices[i++] = radius;
      }
    }
    if (!count) return true;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return false;
    gl.viewport(0,0,width,height);
    gl.uniform2f(this.viewport,width,height);
    gl.uniform1f(this.scale,matrix.a);
    // Two texels per segment let the renderer submit all quads as one triangle list.
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, segmentsPerRow * 2, Math.ceil(count / segmentsPerRow),
      gl.RGBA, gl.FLOAT, this.vertices);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, count * 6);
    if (gl.isContextLost()) return false;
    context.drawImage(this.canvas,0,0,width/matrix.a,height/matrix.a);
    return true;
  }

  release(): void {
    if (--this.users) return;
    GpuStrokes.byDocument.delete(this.canvas.ownerDocument);
    this.gl.deleteTexture(this.segments);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.width = this.canvas.height = 0;
  }
}
