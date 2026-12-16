# Charts

Interactive charts for dashboards, time series and 3D data.

![Four chart examples showing a line and area chart, a heatmap, candlesticks, and a 3D surface side by side](readme-assets/charts-gallery.png)

| Package | What it provides |
| --- | --- |
| [`@fae-suite/charts-core`](packages/core/) | Data buffers, scales, interactions, and renderer contracts. |
| [`@fae-suite/charts-cartesian`](packages/cartesian/) | Browser charts, dashboard plots, heatmaps, and OHLC series. |
| [`@fae-suite/charts-spatial`](packages/spatial/) | 3D surfaces, fields, and volumes with Canvas and WebGL 2. |

## Install

Use Cartesian for the [line chart](https://github.com/1F43/fae-suite-showcase/blob/main/charts/docs/index.md) below or Spatial for a [3D scatter plot](https://github.com/1F43/fae-suite-showcase/blob/main/charts/docs/spatial.md). Both install Charts Core automatically. Add Core directly if you import its buffers, scales or interaction tools.

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm install @fae-suite/charts-cartesian` | `pnpm add @fae-suite/charts-cartesian` | `yarn add @fae-suite/charts-cartesian` | `bun add @fae-suite/charts-cartesian` |
| `npm install @fae-suite/charts-spatial` | `pnpm add @fae-suite/charts-spatial` | `yarn add @fae-suite/charts-spatial` | `bun add @fae-suite/charts-spatial` |
| `npm install @fae-suite/charts-core` | `pnpm add @fae-suite/charts-core` | `yarn add @fae-suite/charts-core` | `bun add @fae-suite/charts-core` |

Keep installed Charts packages on the same version.

## Draw a line chart

Requests peak at 60 in minute two.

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
  accessibleLabel: 'Requests per minute',
  xAxis: { title: 'Minute' },
  yAxis: { title: 'Requests' },
  series: [{
    id: 'requests', name: 'Requests', color: '#3273dc',
    data: [{ x: 1, y: 42 }, { x: 2, y: 60 }, { x: 3, y: 51 }],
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
    accessibleLabel: 'Requests per minute',
    xAxis: { title: 'Minute' },
    yAxis: { title: 'Requests' },
    series: [{
      id: 'requests', name: 'Requests', color: '#3273dc',
      data: [{ x: 1, y: 42 }, { x: 2, y: 60 }, { x: 3, y: 51 }],
    }],
  });
  return () => chart.dispose();
}

export default function RequestsChart() {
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
    accessibleLabel: 'Requests per minute',
    xAxis: { title: 'Minute' },
    yAxis: { title: 'Requests' },
    series: [{
      id: 'requests', name: 'Requests', color: '#3273dc',
      data: [{ x: 1, y: 42 }, { x: 2, y: 60 }, { x: 3, y: 51 }],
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
    accessibleLabel: 'Requests per minute',
    xAxis: { title: 'Minute' },
    yAxis: { title: 'Requests' },
    series: [{
      id: 'requests', name: 'Requests', color: '#3273dc',
      data: [{ x: 1, y: 42 }, { x: 2, y: 60 }, { x: 3, y: 51 }],
    }],
  });
  return () => chart.dispose();
}

@Component({
  selector: 'requests-chart',
  standalone: true,
  template: '<div #host style="position: relative; height: 24rem"></div>',
})
export class RequestsChart {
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
<requests-chart></requests-chart>
<script type="module" src="./main.ts"></script>
```

```ts
import { createCartesianChart } from '@fae-suite/charts-cartesian';
import '@fae-suite/charts-cartesian/tooltip.css';

function mountChart(host: HTMLElement) {
  const chart = createCartesianChart(host, {
    accessibleLabel: 'Requests per minute',
    xAxis: { title: 'Minute' },
    yAxis: { title: 'Requests' },
    series: [{
      id: 'requests', name: 'Requests', color: '#3273dc',
      data: [{ x: 1, y: 42 }, { x: 2, y: 60 }, { x: 3, y: 51 }],
    }],
  });
  return () => chart.dispose();
}

class RequestsChart extends HTMLElement {
  private dispose?: () => void;
  connectedCallback() {
    this.style.cssText = 'display: block; position: relative; height: 24rem';
    this.dispose = mountChart(this);
  }
  disconnectedCallback() { this.dispose?.(); }
}

customElements.define('requests-chart', RequestsChart);
```

</details>

## Build from source

Node.js 22.18+

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm ci` | `pnpm install` | `yarn install` | `bun install` |
| `npm run build` | `pnpm run build` | `yarn run build` | `bun run build` |
| `npm test` | `pnpm test` | `yarn test` | `bun run test` |
| `npm run check:package` | `pnpm run check:package` | `yarn run check:package` | `bun run check:package` |

## License

[MIT](LICENSE)
