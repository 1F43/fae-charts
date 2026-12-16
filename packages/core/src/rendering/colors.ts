/** Provides color literal, substitute CSS variables, and render color for colors. */

import { requiredAt } from '../data/arrayAccess.js';
export type RenderRgba = readonly [number, number, number, number];

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function byte(value: number): number {
  return Math.round(clamp(value, 0, 255));
}

export function parseColorLiteral(input: string): RenderRgba | null {
  const color = input.trim().toLowerCase();
  if (!color) return null;
  if (color === 'transparent') return [0, 0, 0, 0];

  const hex = /^#[a-f\d]+$/.test(color) ? color.slice(1) : '';
  if (hex.length === 3 || hex.length === 4) {
    return [
      parseInt(hex[0] + requiredAt(hex, 0), 16),
      parseInt(hex[1] + requiredAt(hex, 1), 16),
      parseInt(hex[2] + requiredAt(hex, 2), 16),
      hex.length === 4 ? parseInt(hex[3] + requiredAt(hex, 3), 16) / 255 : 1,
    ];
  }
  if (hex.length === 6 || hex.length === 8) {
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
      hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
    ];
  }

  const srgb = /^color\(srgb\s+([^\s]+)\s+([^\s]+)\s+([^\s/)]+)(?:\s*\/\s*([^\s)]+))?\)$/.exec(color);
  if (srgb) {
    const r = Number(srgb[1]), g = Number(srgb[2]), b = Number(srgb[3]), a = Number(srgb[4] ?? '1');
    if ([r, g, b, a].every(Number.isFinite)) return [byte(r * 255), byte(g * 255), byte(b * 255), clamp(a, 0, 1)];
  }
  const rgba = color.match(/^rgba?\(([^)]+)\)$/i);
  if (!rgba) return null;
  const parts = requiredAt(rgba, 1)
    .split(',')
    .map((part) => part.trim());
  if (parts.length < 3) return null;
  const values = parts.map(Number);
  if (!values.every(Number.isFinite)) return null;
  return [
    byte(requiredAt(values, 0)),
    byte(requiredAt(values, 1)),
    byte(requiredAt(values, 2)),
    clamp(values[3] ?? 1, 0, 1),
  ];
}

/** Replaces each outermost `var(--name[, fallback])`, where the fallback may
 * itself contain parentheses (`rgba(...)`) or a nested `var()`. */
export function substituteCssVariables(input: string, lookup: (name: string) => string): string {
  let output = '';
  let cursor = 0;
  while (cursor < input.length) {
    const start = input.indexOf('var(', cursor);
    if (start < 0) {
      output += input.slice(cursor);
      break;
    }
    output += input.slice(cursor, start);
    let depth = 0,
      comma = -1,
      end = -1;
    for (let index = start + 3; index < input.length; index++) {
      const character = input[index];
      if (character === '(') depth++;
      else if (character === ',' && depth === 1 && comma < 0) comma = index;
      else if (character === ')' && --depth === 0) {
        end = index;
        break;
      }
    }
    if (end < 0) {
      output += input.slice(start);
      break;
    }
    const name = input.slice(start + 4, comma < 0 ? end : comma).trim();
    const fallback = comma < 0 ? '' : input.slice(comma + 1, end).trim();
    output += lookup(name) || fallback || input.slice(start, end + 1);
    cursor = end + 1;
  }
  return output;
}

function needsComputedColor(input: string): boolean {
  return /(?:light-dark|contrast-color|color-mix)\(/i.test(input) ||
    /^(?:Canvas|CanvasText|ButtonFace|ButtonText|GrayText|Highlight|HighlightText|AccentColor|AccentColorText|LinkText|VisitedText|Mark|MarkText|currentColor)$/i.test(input);
}

export function resolveRenderColor(input: string, doc = globalThis.document, element?: Element): string {
  if (!input || typeof input !== 'string') return input;
  // Literal colors need no theme lookup. In particular, do not retain every
  // transient gradient stop merely to return its already resolved CSS string.
  const trimmed = input.trim();
  let resolved = trimmed;
  if (resolved.includes('var(') && doc?.defaultView) {
    const localStyle = element && doc.defaultView.getComputedStyle(element);
    const bodyStyle = doc.body ? doc.defaultView.getComputedStyle(doc.body) : null;
    const rootStyle = doc.defaultView.getComputedStyle(doc.documentElement);
    const lookup = (resource: string) =>
      localStyle?.getPropertyValue(resource).trim() ||
      doc.body?.style.getPropertyValue(resource).trim() ||
      bodyStyle?.getPropertyValue(resource).trim() ||
      doc.documentElement.style.getPropertyValue(resource).trim() ||
      rootStyle.getPropertyValue(resource).trim();
    for (let depth = 0; depth < 8 && resolved.includes('var('); depth += 1) {
      const next = substituteCssVariables(resolved, lookup);
      if (next === resolved) break;
      resolved = next;
    }
  }
  if (needsComputedColor(resolved) && doc?.defaultView) {
    const parent = element?.parentElement ?? doc.body;
    if (parent) {
      const probe = doc.createElement('span');
      probe.style.display = 'none';
      if (element) {
        const style = doc.defaultView.getComputedStyle(element);
        probe.style.colorScheme = style.colorScheme;
        if (resolved.toLowerCase() === 'currentcolor') return style.color || resolved;
      }
      probe.style.color = resolved;
      if (!probe.style.color) return resolved;
      parent.append(probe);
      try { return doc.defaultView.getComputedStyle(probe).color || resolved; }
      finally { probe.remove(); }
    }
  }
  return resolved;
}

export class RenderColors {
  private readonly resolved = new Map<string, string>();
  private readonly parsed = new Map<string, RenderRgba>();
  private parser?: CanvasRenderingContext2D | null;
  constructor(private readonly doc = globalThis.document, private readonly element?: Element) {}

  resolve(input: string): string {
    if (!input.includes('var(') && !needsComputedColor(input)) return input.trim();
    const cached = this.resolved.get(input);
    if (cached !== undefined) return cached;
    const value = resolveRenderColor(input, this.doc, this.element);
    if (this.resolved.size >= 512) this.resolved.clear();
    this.resolved.set(input, value);
    return value;
  }

  parse(input: string): RenderRgba {
    const color = this.resolve(input);
    const hit = this.parsed.get(color);
    if (hit) return hit;
    let result = parseColorLiteral(color);
    if (!result && this.doc) {
      if (this.parser === undefined) this.parser = this.doc.createElement('canvas').getContext('2d');
      if (this.parser) {
        this.parser.fillStyle = 'transparent';
        this.parser.fillStyle = color;
        result = parseColorLiteral(this.parser.fillStyle);
      }
    }
    const rgba: RenderRgba = result ?? [0, 0, 0, 0];
    if (this.parsed.size >= 1024) this.parsed.clear();
    this.parsed.set(color, rgba);
    return rgba;
  }

  clear(): void {
    this.resolved.clear();
    this.parsed.clear();
    this.parser = undefined;
  }
}

export function parseRenderColor(input: string): RenderRgba {
  return parseColorLiteral(input) ?? new RenderColors().parse(input);
}

export function renderColorWithAlpha(input: string, alpha: number, precision: 'percent' | 'full' = 'percent'): string {
  const value = clamp(alpha, 0, 1);
  const amount = precision === 'full' ? value : Math.round(value * 100) / 100;
  if (input.includes('var(')) return `color-mix(in srgb, ${input} ${amount * 100}%, transparent)`;
  const [r, g, b, a] = parseRenderColor(input);
  return `rgba(${r}, ${g}, ${b}, ${(a * amount).toFixed(precision === 'full' ? 6 : 3)})`;
}
