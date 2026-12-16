/** Prepares dense series snapshots and interpolates between dashboard states. */

import { ChartTween, motionMarkLimit } from '@fae-suite/charts-core';
import { datum, type Data, type Datum, type Series } from './model.js';

export function denseSeries(series: Series[]) {
  let count = 0;
  function dense(rows?: Data[]): boolean {
    if (!rows) return false;
    count += rows.length;
    if (count >= motionMarkLimit) return true;
    return rows.some(row => typeof row === 'object' && !Array.isArray(row) && dense(row.children));
  }
  return series.some(layer => {
    count += layer.links?.length ?? 0;
    for (const profile of layer.itemPayload?.profiles ?? []) count += profile.length;
    return dense(layer.data) || count >= motionMarkLimit;
  });
}

function key(row: Datum, index: number) {
  return row.name ?? (Array.isArray(row.value) && typeof row.value[0] === 'string' ? row.value[0] : index);
}

export function dashboardTransition(before: Series[], after: Series[]) {
  const tween = new ChartTween();
  function numbers<T extends number | string>(from: T[], to: T[]) {
    const values = to.slice();
    to.forEach((value, i) => tween.number(from[i], value, n => { values[i] = n as T; }));
    return values;
  }
  function rows(from: Data[], to: Data[]): Datum[] {
    const previous = new Map(from.map((data, i) => {
      const row = datum(data);
      return [key(row, i), row];
    }));
    return to.map((data, i) => {
      const row = { ...datum(data) };
      const old = previous.get(key(row, i));
      if (old?.children && row.children) row.children = rows(old.children, row.children);
      if (Array.isArray(row.value) && Array.isArray(old?.value)) row.value = numbers(old.value, row.value);
      else tween.number(old ? old.value : 0, row.value, n => { row.value = n; });
      return row;
    });
  }
  const previous = new Map(before.map((layer, i) => [layer.id ?? layer.name ?? i, layer]));
  const series = after.map((layer, i) => {
    const same = before[i];
    const old = same && same.id === layer.id && same.name === layer.name ? same : previous.get(layer.id ?? layer.name ?? i);
    if (!old || old.type !== layer.type) return layer;
    const frame = { ...layer };
    if (old.data && layer.data) frame.data = rows(old.data, layer.data);
    if (layer.type === 'funnel' || layer.type === 'gauge') {
      tween.number(old.min, layer.min, n => { frame.min = n; });
      tween.number(old.max, layer.max, n => { frame.max = n; });
    }
    const profiles = old.itemPayload?.profiles;
    if (profiles && layer.itemPayload?.profiles) frame.itemPayload = { ...layer.itemPayload,
      profiles: layer.itemPayload.profiles.map((profile, j) => numbers(profiles[j] ?? [], profile)) };
    if (old.links && layer.links) {
      const links = new Map(old.links.map(link => [JSON.stringify([link.source, link.target]), link.value]));
      frame.links = layer.links.map(link => {
        const copy = { ...link };
        tween.number(links.get(JSON.stringify([link.source, link.target])), link.value, n => { copy.value = n; });
        return copy;
      });
    }
    return frame;
  });
  return tween.changed ? (progress: number) => {
    tween.sample(progress);
    return series;
  } : undefined;
}
