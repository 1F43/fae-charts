/** Connects spatial chart types, spatial math, and spatial point buffer for spatial projection. */

import { defaultChartPresentation } from '@fae-suite/charts-core';
import type { SpatialChartOptions } from './SpatialChartTypes.js';
import { lookAtMatrix, multiplyMatrix, perspectiveMatrix, projectPoint, type Matrix4 } from './SpatialMath.js';
import type { SpatialPointBuffer } from './SpatialPointBuffer.js';

export class SpatialProjection {
  matrix: Matrix4 = new Float32Array(16);
  points = new Float32Array(0);
  // A segment or face can cross the viewport even when every vertex is offscreen.
  geometryDepths = new Float32Array(0);
  width = 1;
  height = 1;
  private azimuth = -0.75;
  private elevation = 0.48;
  private distance = defaultChartPresentation.spatialCameraDistance;
  private inset = 0;
  private legend = 0;
  private targetX = 0;
  private targetY = 0;
  private targetZ = 0;
  private cameraRevision = 0;
  private pendingVolume = false;
  private projectedDataRevision = -1;
  private projectedCameraRevision = -1;
  revision = 0;

  getCamera() { return { azimuth: this.azimuth, elevation: this.elevation, distance: this.distance }; }

  resetTarget() {
    if (!this.targetX && !this.targetY && !this.targetZ) return;
    this.targetX = this.targetY = this.targetZ = 0;
    this.cameraRevision++;
  }

  configure(camera: SpatialChartOptions['camera']): boolean {
    if (!camera) return false;
    const azimuth = camera.azimuth ?? this.azimuth;
    const elevation = camera.elevation ?? this.elevation;
    const distance = camera.distance ?? this.distance;
    if (!Number.isFinite(azimuth) || !Number.isFinite(elevation) || !Number.isFinite(distance) || distance <= 0) {
      throw new RangeError('Camera angles must be finite and distance must be positive.');
    }
    if (azimuth === this.azimuth && elevation === this.elevation && distance === this.distance) return false;
    this.azimuth = azimuth;
    this.elevation = elevation;
    this.distance = distance;
    this.cameraRevision++;
    return true;
  }

  update(buffer: SpatialPointBuffer, width: number, height: number, inset: number, legend: number): boolean {
    if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
    if (this.inset !== inset || this.legend !== legend) {
      this.inset = inset;
      this.legend = legend;
      this.cameraRevision++;
    }
    const nextWidth = Math.max(1, width);
    const nextHeight = Math.max(1, height);
    if (
      this.width === nextWidth &&
      this.height === nextHeight &&
      this.projectedDataRevision === buffer.revision &&
      this.projectedCameraRevision === this.cameraRevision
    )
      return false;
    const sameView =
      this.width === nextWidth && this.height === nextHeight && this.projectedCameraRevision === this.cameraRevision;
    this.width = nextWidth;
    this.height = nextHeight;
    if (!sameView) {
      const cosElevation = Math.cos(this.elevation);
      const eye: [number, number, number] = [
        this.targetX + Math.sin(this.azimuth) * cosElevation * this.distance,
        this.targetY + Math.sin(this.elevation) * this.distance,
        this.targetZ + Math.cos(this.azimuth) * cosElevation * this.distance,
      ];
      const perspective = perspectiveMatrix(Math.PI / 4, this.width / this.height, 0.1, 100);
      const band = Math.min(legend, this.height / 2);
      const span = Math.max(1, Math.min(this.width, this.height - band) - 2 * inset);
      perspective[0] = perspective[0]! * span / this.height;
      perspective[5] = perspective[5]! * span / this.height;
      perspective[9] = band / this.height;
      this.matrix = multiplyMatrix(
        perspective,
        lookAtMatrix(eye, [this.targetX, this.targetY, this.targetZ]),
      );
    }
    if (this.points.length !== buffer.positions.length) this.points = new Float32Array(buffer.positions.length);
    const connected = buffer.faces.length || buffer.waterfalls.length || buffer.lines.length || buffer.marks.some(mark => mark.series.type === 'vector');
    const vertexCount = connected ? buffer.points.length : 0;
    const rebuild = this.geometryDepths.length !== vertexCount;
    if (rebuild) this.geometryDepths = new Float32Array(vertexCount);
    const changed = sameView && !rebuild
      ? buffer.getPositionChanges(this.projectedDataRevision)
      : { from: 0, to: buffer.points.length };
    const pending = this.pendingVolume;
    const layer = buffer.marks[0];
    this.pendingVolume = layer?.series.type === 'volume' && layer.series.renderer !== 'voxels'
      && layer.start === 0 && layer.end === buffer.points.length && buffer.marks.length === 1;
    if (!this.pendingVolume) this.project(buffer, pending ? 0 : changed.from, pending ? buffer.points.length : changed.to);
    this.projectedDataRevision = buffer.revision;
    this.projectedCameraRevision = this.cameraRevision;
    this.revision++;
    return true;
  }

  ensureVolume(buffer: SpatialPointBuffer) {
    if (!this.pendingVolume) return;
    this.pendingVolume = false;
    this.project(buffer, 0, buffer.points.length);
  }

  private project(buffer: SpatialPointBuffer, from: number, to: number) {
    const vertexCount = this.geometryDepths.length;
    for (let index = from; index < to; index += 1) {
      const projected = projectPoint(
        this.matrix,
        buffer.positions[index * 3]!,
        buffer.positions[index * 3 + 1]!,
        buffer.positions[index * 3 + 2]!,
        this.width,
        this.height,
      );
      this.points[index * 3] = projected.x;
      this.points[index * 3 + 1] = projected.y;
      this.points[index * 3 + 2] = projected.visible ? projected.depth : Number.POSITIVE_INFINITY;
      if (vertexCount) this.geometryDepths[index] = projected.depth >= -1 && projected.depth < 1 ? projected.depth : Infinity;
    }
  }

  public orbit(deltaX: number, deltaY: number): void {
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    this.azimuth -= deltaX * 0.008;
    this.elevation = Math.max(-1.25, Math.min(1.25, this.elevation + deltaY * 0.008));
    this.cameraRevision += 1;
  }

  public zoom(delta: number): void {
    if (!Number.isFinite(delta)) return;
    this.distance = Math.max(2.4, Math.min(12, this.distance * Math.exp(delta * 0.001)));
    this.cameraRevision += 1;
  }

  public pan(deltaX: number, deltaY: number): void {
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return;
    const band = Math.min(this.legend, this.height / 2);
    const span = Math.max(1, Math.min(this.width, this.height - band) - 2 * this.inset);
    const scale = 2 * this.distance * Math.tan(Math.PI / 8) / span;
    const cos = Math.cos(this.azimuth), sin = Math.sin(this.azimuth);
    const depth = deltaY * Math.sin(this.elevation);
    this.targetX -= (deltaX * cos + depth * sin) * scale;
    this.targetZ += (deltaX * sin - depth * cos) * scale;
    this.targetY += deltaY * Math.cos(this.elevation) * scale;
    this.cameraRevision += 1;
  }
}
