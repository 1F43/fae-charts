/** Provides calendar ticks for scales. */

const day = 86_400_000;
const fixedSteps = [1, 5, 10, 50, 100, 250, 500, 1000, 5000, 15000, 30000, 60000, 300000, 900000,
  1800000, 3600000, 10800000, 21600000, 43200000, day, 2 * day, 7 * day, 14 * day];

export function calendarTicks(min: number, max: number, count: number): number[] {
  if (![min, max, count].every(Number.isFinite) || min > max) return [];
  const target = (max - min) / Math.max(1, Math.min(100, count));
  const step = fixedSteps.find((value) => value >= target);
  const ticks: number[] = [];
  if (step) {
    const offset = step >= 7 * day ? 4 * day : 0;
    for (let time = offset + Math.ceil((min - offset) / step) * step; time <= max; time += step) {
      ticks.push(time);
      if (ticks.length >= 101 || time + step === time) break;
    }
  } else {
    const months = [1, 3, 6, 12, 24, 60, 120].find((n) => n * 30.44 * day >= target)
      ?? Math.ceil(target / (365.25 * day)) * 12;
    const date = new Date(min);
    const monthIndex = date.getUTCFullYear() * 12 + date.getUTCMonth();
    date.setUTCDate(1);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCMonth(date.getUTCMonth() - ((monthIndex % months + months) % months));
    while (date.getTime() <= max && ticks.length < 101) {
      if (date.getTime() >= min) ticks.push(date.getTime());
      date.setUTCMonth(date.getUTCMonth() + months);
    }
  }
  return ticks;
}
