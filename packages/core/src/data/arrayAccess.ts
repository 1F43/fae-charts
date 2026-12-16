/** Provides required at for array access. */

/**
 * Read an element whose presence is required by an algorithm's bounds contract.
 * Unlike a non-null assertion, this also rejects sparse or malformed host input.
 * Keep optional lookups as ordinary indexing with a guard or fallback instead.
 */
export function requiredAt<T>(values: ArrayLike<T>, index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing array element at index ${index} (length ${values.length}).`);
  return value;
}
