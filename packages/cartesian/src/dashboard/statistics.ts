/** Calculates box-plot summaries from numeric samples. */

import type { BoxSummary } from './box.js';

export function summarizeBox(label: string, samples: Iterable<number>, whisker = 1.5): BoxSummary {
  if (!Number.isFinite(whisker) || whisker < 0) throw new RangeError('Whisker length must be finite and nonnegative.');
  const values = Array.from(samples).filter(Number.isFinite).sort((a, b) => a - b);
  if (!values.length) throw new RangeError('A box needs at least one finite sample.');
  const quantile = (p: number) => {
    const index = (values.length - 1) * p;
    const fraction = index % 1;
    return (1 - fraction) * values[Math.floor(index)]! + fraction * values[Math.ceil(index)]!;
  };
  const q1 = quantile(0.25), median = quantile(0.5), q3 = quantile(0.75);
  const fence = whisker === 0 ? 0 : (q3 - q1) * whisker;
  let low = 0, high = values.length - 1;
  while (low <= high && values[low]! < q1 - fence) low++;
  while (high >= low && values[high]! > q3 + fence) high--;
  if (low > high) return { label, values: [q1, q1, median, q3, q3], outliers: values };
  return { label, values: [Math.min(q1, values[low]!), q1, median, q3, Math.max(q3, values[high]!)],
    outliers: [...values.slice(0, low), ...values.slice(high + 1)] };
}
