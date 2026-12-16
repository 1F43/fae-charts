/** Provides stroke vertex and stroke fragment for stroke shaders. */

export const segmentsPerRow = 512;

export const strokeVertex = `#version 300 es
precision highp float;
uniform highp sampler2D segments;
uniform vec2 viewport;
uniform float scale;
out vec2 local;
flat out float span;
flat out vec4 colorRadius;
void main() {
  const int rowSize = ${segmentsPerRow};
  const int corners[6] = int[6](0, 1, 2, 2, 1, 3);
  int segment = gl_VertexID / 6;
  int corner = corners[gl_VertexID % 6];
  ivec2 cell = ivec2(2 * (segment % rowSize), segment / rowSize);
  vec4 ends = texelFetch(segments, cell, 0);
  vec4 ink = texelFetch(segments, cell + ivec2(1, 0), 0);
  vec2 a = ends.xy * scale;
  vec2 delta = (ends.zw - ends.xy) * scale;
  span = length(delta);
  vec2 tangent = span > 0.0 ? delta / span : vec2(1.0, 0.0);
  vec2 normal = vec2(-tangent.y, tangent.x);
  float extent = ink.w * scale + 0.5;
  float right = float(corner / 2);
  float side = float(corner % 2) * 2.0 - 1.0;
  local = vec2(mix(-extent, span + extent, right), extent * side);
  vec2 ndc = (a + local.x * tangent + local.y * normal) / viewport * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  colorRadius = vec4(ink.rgb, ink.w * scale);
}`;

export const strokeFragment = `#version 300 es
precision highp float;
in vec2 local;
flat in float span;
flat in vec4 colorRadius;
out vec4 pixel;
void main() {
  vec2 nearest = vec2(clamp(local.x, 0.0, span), 0.0);
  float coverage = clamp(colorRadius.a + 0.5 - length(local - nearest), 0.0, 1.0);
  pixel = vec4(colorRadius.rgb * coverage, coverage);
}`;
