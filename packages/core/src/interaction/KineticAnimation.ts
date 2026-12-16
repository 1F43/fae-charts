/** Continues chart movement after a gesture and decays it over time. */

import { requiredAt } from '../data/arrayAccess.js';
/**
 * KineticAnimation
 *
 * Implements inertial (kinetic) scrolling: after a flick gesture,
 * the chart continues scrolling with exponential decay.
 */

interface PositionEntry {
  position: number;
  time: number;
}

export class KineticAnimation {
  private _position1: PositionEntry | null = null;
  private _position2: PositionEntry | null = null;
  private _position3: PositionEntry | null = null;
  private _position4: PositionEntry | null = null;

  private _animationStartPosition: PositionEntry | null = null;
  private _durationMsecs = 0;
  private _speedPxPerMsec = 0;

  constructor(
    private _minSpeed: number,
    private _maxSpeed: number,
    private _dumpingCoeff: number,
    private _minMove: number,
  ) {}


  /**
   * Add a position sample during user interaction.
   * Called repeatedly during mouse/touch drag.
   */
  addPosition(position: number, time: number): void {
    if (this._position1 !== null) {
      if (this._position1.time === time) {
        this._position1.position = position;
        return;
      }
      if (Math.abs(this._position1.position - position) < this._minMove) {
        return;
      }
    }

    this._position4 = this._position3;
    this._position3 = this._position2;
    this._position2 = this._position1;
    this._position1 = { time, position };
  }

  /**
   * Start the kinetic animation from the given position.
   * Called when the user releases the drag.
   * Returns true if animation was started, false if movement was too small.
   */
  start(position: number, time: number): boolean {
    if (this._position1 === null || this._position2 === null) return false;

    // Max delay between last position and release
    if (time - this._position1.time > 50) return false;

    // Calculate weighted average speed
    const speed1 = this._speedPxPerMSec(this._position1, this._position2);
    const distance1 = this._distanceBetweenPoints(this._position1, this._position2);

    const speedItems: number[] = [speed1];
    const distanceItems: number[] = [distance1];
    let totalDistance = distance1;

    // Include previous segments if direction matches
    if (this._position3 !== null) {
      const speed2 = this._speedPxPerMSec(this._position2, this._position3);
      if (Math.sign(speed2) === Math.sign(speed1)) {
        const distance2 = this._distanceBetweenPoints(this._position2, this._position3);
        speedItems.push(speed2);
        distanceItems.push(distance2);
        totalDistance += distance2;

        if (this._position4 !== null) {
          const speed3 = this._speedPxPerMSec(this._position3, this._position4);
          if (Math.sign(speed3) === Math.sign(speed1)) {
            const distance3 = this._distanceBetweenPoints(this._position3, this._position4);
            speedItems.push(speed3);
            distanceItems.push(distance3);
            totalDistance += distance3;
          }
        }
      }
    }

    // Weighted average speed (more weight = more distance)
    let resultSpeed = 0;
    for (let i = 0; i < speedItems.length; i++) {
      resultSpeed += (requiredAt(distanceItems, i) / totalDistance) * requiredAt(speedItems, i);
    }

    if (Math.abs(resultSpeed) < this._minSpeed) return false;

    this._animationStartPosition = { position, time };
    this._speedPxPerMsec = resultSpeed;
    this._durationMsecs = this._durationMSecFromSpeed(Math.abs(resultSpeed));

    return true;
  }

  /**
   * Get the animation position at the given time.
   */
  getPosition(time: number): number {
    const startPos = this._animationStartPosition;
    if (!startPos) throw new Error('Kinetic animation has not started.');
    const durationMsecs = time - startPos.time;
    return (
      startPos.position +
      (this._speedPxPerMsec * (Math.pow(this._dumpingCoeff, durationMsecs) - 1)) / Math.log(this._dumpingCoeff)
    );
  }

  /**
   * Check if the animation has finished.
   */
  finished(time: number): boolean {
    return this._animationStartPosition === null || this._progressDuration(time) === this._durationMsecs;
  }

  /**
   * Stop the animation immediately.
   */
  stop(): void {
    this._animationStartPosition = null;
  }

  /** Callback when animation completes */
  onFinished?: () => void;


  private _progressDuration(time: number): number {
    const startPos = this._animationStartPosition;
    if (!startPos) throw new Error('Kinetic animation has not started.');
    const progress = time - startPos.time;
    return Math.min(progress, this._durationMsecs);
  }

  private _distanceBetweenPoints(pos1: PositionEntry, pos2: PositionEntry): number {
    return pos1.position - pos2.position;
  }

  private _speedPxPerMSec(pos1: PositionEntry, pos2: PositionEntry): number {
    const speed = (pos1.position - pos2.position) / (pos1.time - pos2.time);
    return Math.sign(speed) * Math.min(Math.abs(speed), this._maxSpeed);
  }

  private _durationMSecFromSpeed(speed: number): number {
    const lnDumpingCoeff = Math.log(this._dumpingCoeff);
    // Epsilon distance = 1px (animation stops when remaining distance < 1px)
    return Math.log((1 * lnDumpingCoeff) / -speed) / lnDumpingCoeff;
  }
}

/**
 * Default kinetic animation constants.
 */
export const KineticAnimationDefaults = {
  /** Min scroll speed in px/sec — below this, no animation starts */
  minScrollSpeed: 0.2,
  /** Max scroll speed in px/sec — caps the initial velocity */
  maxScrollSpeed: 7,
  /** Exponential decay coefficient (0.997 = very smooth, slow decay) */
  dumpingCoeff: 0.997,
  /** Min movement in px to start animation */
  minMove: 15,
};

/**
 * Create a KineticAnimation instance with the default constants,
 * adjusted for a given bar spacing.
 */
export function createKineticAnimation(barSpacing: number): KineticAnimation {
  const d = KineticAnimationDefaults;
  return new KineticAnimation(
    d.minScrollSpeed / barSpacing,
    d.maxScrollSpeed / barSpacing,
    d.dumpingCoeff,
    d.minMove / barSpacing,
  );
}
