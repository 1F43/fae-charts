/** Connects array access, format, and locale for numeric text. */

import { requiredAt } from '../data/arrayAccess.js';
import { formatNumber } from './format.js';
import { resolveLocale } from './locale.js';

/** Localize an already rounded label, retaining adaptive precision and exponent notation. */
export function localizeNumericText(text: string, locale?: string): string {
  const match = /^([+-]?\d+(?:\.\d+)?)(.*)$/.exec(text);
  if (!match) return text;
  const digits = requiredAt(match, 1).split('.')[1]?.length ?? 0;
  const suffixes = {
    en: { K: 'K', M: 'M', B: 'B' },
    fr: { K: ' k', M: ' M', B: ' Md' },
    es: { K: ' mil', M: ' M', B: ' mil M' },
    de: { K: ' Tsd.', M: ' Mio.', B: ' Mrd.' },
    zh: { K: '千', M: '百万', B: '十亿' },
  };
  const suffix = match[2];
  const units = suffixes[resolveLocale(locale).language];
  return (
    formatNumber(Number(match[1]), locale, {
      useGrouping: false,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }) + (suffix === 'K' || suffix === 'M' || suffix === 'B' ? units[suffix] : suffix)
  );
}
