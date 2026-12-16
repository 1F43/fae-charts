/** Provides spatial math for spatial. */

import { requiredAt } from '@fae-suite/charts-core';
export type Matrix4 = Float32Array;

export function identityMatrix(): Matrix4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function multiplyMatrix(left: Matrix4, right: Matrix4): Matrix4 {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        requiredAt(left, row) * requiredAt(right, column * 4) +
        requiredAt(left, 4 + row) * requiredAt(right, column * 4 + 1) +
        requiredAt(left, 8 + row) * requiredAt(right, column * 4 + 2) +
        requiredAt(left, 12 + row) * requiredAt(right, column * 4 + 3);
    }
  }
  return out;
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export function perspectiveMatrix(fovRadians: number, aspect: number, near: number, far: number): Matrix4 {
  const f = 1 / Math.tan(fovRadians / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / Math.max(Number.EPSILON, aspect),
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * range,
    -1,
    0,
    0,
    2 * far * near * range,
    0,
  ]);
}

export function lookAtMatrix(
  eye: readonly [number, number, number],
  target: readonly [number, number, number],
  up: readonly [number, number, number] = [0, 1, 0],
): Matrix4 {
  const [zx, zy, zz] = normalize3(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]);
  const [xx, xy, xz] = normalize3(up[1] * zz - up[2] * zy, up[2] * zx - up[0] * zz, up[0] * zy - up[1] * zx);
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx,
    yx,
    zx,
    0,
    xy,
    yy,
    zy,
    0,
    xz,
    yz,
    zz,
    0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export function projectPoint(
  matrix: Matrix4,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
): { x: number; y: number; depth: number; visible: boolean } {
  const clipX =
    requiredAt(matrix, 0) * x + requiredAt(matrix, 4) * y + requiredAt(matrix, 8) * z + requiredAt(matrix, 12);
  const clipY =
    requiredAt(matrix, 1) * x + requiredAt(matrix, 5) * y + requiredAt(matrix, 9) * z + requiredAt(matrix, 13);
  const clipZ =
    requiredAt(matrix, 2) * x + requiredAt(matrix, 6) * y + requiredAt(matrix, 10) * z + requiredAt(matrix, 14);
  const clipW =
    requiredAt(matrix, 3) * x + requiredAt(matrix, 7) * y + requiredAt(matrix, 11) * z + requiredAt(matrix, 15);
  if (!Number.isFinite(clipW) || clipW <= 0) return { x: 0, y: 0, depth: 1, visible: false };
  const nx = clipX / clipW;
  const ny = clipY / clipW;
  const nz = clipZ / clipW;
  return {
    x: (nx * 0.5 + 0.5) * width,
    y: (1 - (ny * 0.5 + 0.5)) * height,
    depth: nz,
    visible: nx >= -1.1 && nx <= 1.1 && ny >= -1.1 && ny <= 1.1 && nz >= -1 && nz <= 1,
  };
}
