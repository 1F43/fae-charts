/** Provides time scale range for scales. */

export class Range {
  constructor(
    private readonly _left: number,
    private readonly _right: number,
  ) {}

  left(): number {
    return this._left;
  }
  right(): number {
    return this._right;
  }
  count(): number {
    return this._right - this._left + 1;
  }
  contains(index: number): boolean {
    return this._left <= index && index <= this._right;
  }
}
