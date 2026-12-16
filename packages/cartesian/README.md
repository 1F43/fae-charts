# Cartesian Charts

Plot time series, candlesticks, heatmaps and dashboard charts in the browser.

![Heatmap](readme-assets/cartesian.png)

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm install @fae-suite/charts-cartesian` | `pnpm add @fae-suite/charts-cartesian` | `yarn add @fae-suite/charts-cartesian` | `bun add @fae-suite/charts-cartesian` |

## Draw two candles

The first candle closes higher, the second lower.

<details>
<summary>TypeScript</summary>

```html
<div id="plot" style="position: relative; height: 24rem"></div>
<script type="module" src="./main.ts"></script>
```

```ts
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

const host = document.querySelector<HTMLElement>('#plot')!;
const chart = createCartesianChart(host, {
  accessibleLabel: 'Daily closing prices',
  xAxis: { time: { month: 'short', day: 'numeric', timeZone: 'UTC' } },
  series: [{
    type: 'candlestick', id: 'price', name: 'Daily price',
    data: [
      { time: Date.UTC(2026, 0, 5), open: 98, high: 105, low: 96, close: 103 },
      { time: Date.UTC(2026, 0, 6), open: 103, high: 106, low: 99, close: 100 },
    ],
  }],
});
export const dispose = () => chart.dispose();
```

</details>

<details>
<summary>React</summary>

```tsx
import { useEffect, useRef } from 'react';
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

function mountChart(host: HTMLElement) {
  const chart = createCartesianChart(host, {
    accessibleLabel: 'Daily closing prices',
    xAxis: { time: { month: 'short', day: 'numeric', timeZone: 'UTC' } },
    series: [{
      type: 'candlestick', id: 'price', name: 'Daily price',
      data: [
        { time: Date.UTC(2026, 0, 5), open: 98, high: 105, low: 96, close: 103 },
        { time: Date.UTC(2026, 0, 6), open: 103, high: 106, low: 99, close: 100 },
      ],
    }],
  });
  return () => chart.dispose();
}

export default function PriceChart() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => mountChart(host.current!), []);
  return <div ref={host} style={{ position: 'relative', height: '24rem' }} />;
}
```

</details>

<details>
<summary>Vue</summary>

```vue
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

function mountChart(host: HTMLElement) {
  const chart = createCartesianChart(host, {
    accessibleLabel: 'Daily closing prices',
    xAxis: { time: { month: 'short', day: 'numeric', timeZone: 'UTC' } },
    series: [{
      type: 'candlestick', id: 'price', name: 'Daily price',
      data: [
        { time: Date.UTC(2026, 0, 5), open: 98, high: 105, low: 96, close: 103 },
        { time: Date.UTC(2026, 0, 6), open: 103, high: 106, low: 99, close: 100 },
      ],
    }],
  });
  return () => chart.dispose();
}

const host = ref<HTMLDivElement>();
let dispose: (() => void) | undefined;
onMounted(() => { dispose = mountChart(host.value!); });
onBeforeUnmount(() => dispose?.());
</script>

<template><div ref="host" style="position: relative; height: 24rem"></div></template>
```

</details>

<details>
<summary>Angular</summary>

```ts
import { Component, ElementRef, ViewChild } from '@angular/core';
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

function mountChart(host: HTMLElement) {
  const chart = createCartesianChart(host, {
    accessibleLabel: 'Daily closing prices',
    xAxis: { time: { month: 'short', day: 'numeric', timeZone: 'UTC' } },
    series: [{
      type: 'candlestick', id: 'price', name: 'Daily price',
      data: [
        { time: Date.UTC(2026, 0, 5), open: 98, high: 105, low: 96, close: 103 },
        { time: Date.UTC(2026, 0, 6), open: 103, high: 106, low: 99, close: 100 },
      ],
    }],
  });
  return () => chart.dispose();
}

@Component({
  selector: 'price-chart',
  standalone: true,
  template: '<div #host style="position: relative; height: 24rem"></div>',
})
export class PriceChart {
  @ViewChild('host') host!: ElementRef<HTMLDivElement>;
  private dispose?: () => void;
  ngAfterViewInit() { this.dispose = mountChart(this.host.nativeElement); }
  ngOnDestroy() { this.dispose?.(); }
}
```

</details>

<details>
<summary>Web Components</summary>

```html
<price-chart></price-chart>
<script type="module" src="./main.ts"></script>
```

```ts
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

function mountChart(host: HTMLElement) {
  const chart = createCartesianChart(host, {
    accessibleLabel: 'Daily closing prices',
    xAxis: { time: { month: 'short', day: 'numeric', timeZone: 'UTC' } },
    series: [{
      type: 'candlestick', id: 'price', name: 'Daily price',
      data: [
        { time: Date.UTC(2026, 0, 5), open: 98, high: 105, low: 96, close: 103 },
        { time: Date.UTC(2026, 0, 6), open: 103, high: 106, low: 99, close: 100 },
      ],
    }],
  });
  return () => chart.dispose();
}

class PriceChart extends HTMLElement {
  private dispose?: () => void;
  connectedCallback() {
    this.style.cssText = 'display: block; position: relative; height: 24rem';
    this.dispose = mountChart(this);
  }
  disconnectedCallback() { this.dispose?.(); }
}

customElements.define('price-chart', PriceChart);
```

</details>

[API reference](https://github.com/1F43/fae-suite-showcase/blob/main/charts/cartesian.md) · [Examples](https://github.com/1F43/fae-suite-showcase/blob/main/charts/docs/candlesticks.md) · [MIT](LICENSE)
