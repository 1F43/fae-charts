/** Defines contracts fields for move, leave, and anchor. */

import type { LocaleOptions } from '../localization/index.js';

export interface ChartTooltipSource {
  getTooltipBounds?(): import('./placement.js').TooltipBounds | null;
  getTooltipFormatters?(): Pick<ChartTooltipOptions, 'formatPrice' | 'formatTime' | 'pricePrecision'>;
  getLocale?(): string | undefined;
  getLocaleMessages?(): LocaleOptions['messages'];
  subscribeLocale?(listener: () => void): () => void;
  isTooltipSuppressed?(): boolean;
  subscribeTooltipSuppression?(listener: (suppressed: boolean) => void): () => void;
  getDefaultTooltipContent?(context: ChartTooltipContext, options: ChartTooltipOptions): ChartTooltipContent | null;
  subscribeCrosshair(listener: {
    move?: (x: number, y: number) => void;
    leave?: () => void;
    /** Hovered data changed under an unmoved pointer. */
    data?: () => void;
  }): () => void;
  getTooltipDatumSnapshot?(): ChartTooltipDatumSnapshot | null;
}

export interface ChartTooltipDatumSnapshot {
  key: number;
  anchor: { x: number; y: number };
  data: unknown;
}

export interface ChartTooltipRow {
  detail?: boolean;
  id: string;
  name: string;
  value: string;
  color?: string;
}

export interface ChartTooltipContent {
  title?: string;
  rows: readonly ChartTooltipRow[];
}

export interface ChartTooltipContext {
  pointer: { x: number; y: number };
  /** Snapped plot coordinate used for stable placement while pointer.x remains available. */
  anchor: { x: number; y: number };
  time: number;
  datum: ChartTooltipDatumSnapshot | null;
}

export interface ChartTooltipOptions extends LocaleOptions {
  className?: string;
  offset?: number;
  position?(context: ChartTooltipContext, width: number, height: number): readonly number[] | undefined;
  pricePrecision?: number;
  formatTime?: (time: number) => string;
  formatPrice?: (value: number) => string;
  /** Return structured content without coupling the tooltip to a UI framework. */
  content?(context: ChartTooltipContext): ChartTooltipContent | null;
  /** Optional full DOM customization. The controller still owns placement and lifetime. */
  renderContent?(element: HTMLElement, context: ChartTooltipContext): void;
}
