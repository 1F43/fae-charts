/** Provides vertex for GPU volume. */

import { Canvas2DRenderContext, linkProgram, type RenderColors, type RenderContext, type VolumePass } from '@fae-suite/charts-core';

const vertex = `#version 300 es
uniform mat4 projection;
out vec4 front;
out vec4 back;
void main() {
  vec2 uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  mat4 inv = inverse(projection);
  front = inv * vec4(uv, -1., 1.);
  back = inv * vec4(uv, 1., 1.);
  gl_Position = vec4(uv, 0., 1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform highp sampler3D field;
uniform vec3 lower, upper;
uniform vec4 cold, hot;
uniform float cutoff, density, steps;
in vec4 front;
in vec4 back;
out vec4 pixel;
void main() {
  vec3 origin = front.xyz / front.w;
  vec3 ray = normalize(back.xyz / back.w - origin);
  vec3 safe = mix(ray, vec3(1e-8), lessThan(abs(ray), vec3(1e-8)));
  vec3 a = (lower - origin) / safe, b = (upper - origin) / safe;
  vec3 lo = min(a,b), hi = max(a,b);
  float start = max(0., max(lo.x, max(lo.y, lo.z)));
  float end = min(hi.x, min(hi.y, hi.z));
  if (end <= start) discard;
  vec3 size = vec3(textureSize(field, 0));
  vec3 dir = ray / (upper - lower);
  float count = clamp(ceil(length(dir * (end - start)) * steps), 1., 512.);
  float stride = (end - start) / count;
  vec3 pos = (origin + ray * (start + stride * .5) - lower) / (upper - lower);
  vec3 delta = dir * stride;
  float depth = length(delta.xzy * (size - 1.));
  vec4 acc = vec4(0.);
  for (int i = 0; i < 512; ++i) {
    if (float(i) >= count || acc.a >= .995) break;
    float t = texture(field, (pos.xzy * (size - 1.) + .5) / size).r;
    if (t >= cutoff) {
      vec4 ink = mix(cold, hot, t);
      float alpha = 1. - pow(max(0., 1. - density * ink.a * t), depth);
      acc += (1. - acc.a) * vec4(ink.rgb * alpha, alpha);
    }
    pos += delta;
  }
  pixel = acc;
}`;

export function drawVolume(context: RenderContext, pass: VolumePass) {
  if (context.drawVolume) return context.drawVolume(pass);
  return context instanceof Canvas2DRenderContext && context.drawLayer(GpuVolume, pass);
}

class GpuVolume {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly texture: WebGLTexture;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  private uploaded?: VolumePass;
  private readonly maxSize: number;

  constructor(doc: Document) {
    this.canvas = doc.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', { depth: false, antialias: false, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL2 unavailable.');
    this.gl = gl;
    this.program = linkProgram(gl, vertex, fragment);
    gl.useProgram(this.program);
    for (const name of ['lower', 'upper', 'projection', 'cold', 'hot', 'cutoff', 'density', 'steps'])
      this.locations.set(name, gl.getUniformLocation(this.program, name));
    this.maxSize = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE);
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_3D, filter, gl.LINEAR);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
  }

  draw(context: CanvasRenderingContext2D, colors: RenderColors, pass: VolumePass) {
    const { gl, canvas } = this;
    const { width, height } = context.canvas;
    const { data, dimensions, range: [min, max] } = pass;
    if (gl.isContextLost() || dimensions.some(n => n > this.maxSize)) return false;
    const span = max - min;
    if (this.uploaded?.data !== data || this.uploaded.range !== pass.range || this.uploaded.dimensions !== dimensions) {
      const pixels = new Uint8Array(data.length);
      for (let i = 0; i < pixels.length; i++)
        pixels[i] = span ? Math.round(255 * Math.min(1, Math.max(0, (data[i]!.intensity! - min) / span))) : 255;
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, ...dimensions, 0, gl.RED, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() !== gl.NO_ERROR) { this.uploaded = undefined; return false; }
      this.uploaded = pass;
    }
    if (width !== canvas.width) canvas.width = width;
    if (height !== canvas.height) canvas.height = height;
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return false;
    const u = (name: string) => this.locations.get(name)!;
    const ink = (name: string, value: string) => {
      const [r, g, b, a] = colors.parse(colors.resolve(value));
      gl.uniform4f(u(name), r / 255, g / 255, b / 255, a);
    };
    gl.viewport(0, 0, width, height);
    gl.uniformMatrix4fv(u('projection'), false, pass.matrix);
    gl.uniform3f(u('lower'), ...pass.lower);
    gl.uniform3f(u('upper'), ...pass.upper);
    gl.uniform1f(u('cutoff'), span ? (pass.threshold - min) / span : Number(pass.threshold > max) * 2);
    gl.uniform1f(u('density'), Math.max(0, Math.min(1, pass.opacity)));
    gl.uniform1f(u('steps'), pass.samples);
    ink('cold', pass.low);
    ink('hot', pass.high);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (gl.isContextLost()) return false;
    const scale = context.getTransform();
    context.drawImage(canvas, 0, 0, width / scale.a, height / scale.d);
    return true;
  }

  release() {
    this.uploaded = undefined;
    this.gl.deleteTexture(this.texture);
    this.gl.deleteProgram(this.program);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
