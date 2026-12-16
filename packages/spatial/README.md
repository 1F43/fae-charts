# Spatial Charts

Plot 3D points, lines, surfaces and fields. Drag to rotate the view or scroll to zoom.

![3D surface](readme-assets/spatial.png)

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm install @fae-suite/charts-spatial` | `pnpm add @fae-suite/charts-spatial` | `yarn add @fae-suite/charts-spatial` | `bun add @fae-suite/charts-spatial` |

## Plot a scan

Drag to rotate the scan.

<details>
<summary>TypeScript</summary>

```html
<div id="plot" style="position: relative; height: 24rem"></div>
<script type="module" src="./main.ts"></script>
```

```ts
import { createSpatialChart } from '@fae-suite/charts-spatial';
import '@fae-suite/charts-spatial/styles.css';

const host = document.querySelector<HTMLElement>('#plot')!;
const chart = createSpatialChart(host, {
  accessibleLabel: 'Five elevation samples',
  series: [{
    id: 'scan', name: 'Elevation', type: 'scatter',
    data: [
      { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
      { x: 0.5, y: 0.5, z: 1 },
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
import { createSpatialChart } from '@fae-suite/charts-spatial';
import '@fae-suite/charts-spatial/styles.css';

function mountChart(host: HTMLElement) {
  const chart = createSpatialChart(host, {
    accessibleLabel: 'Five elevation samples',
    series: [{
      id: 'scan', name: 'Elevation', type: 'scatter',
      data: [
        { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
        { x: 0.5, y: 0.5, z: 1 },
      ],
    }],
  });
  return () => chart.dispose();
}

export default function ScanChart() {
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
import { createSpatialChart } from '@fae-suite/charts-spatial';
import '@fae-suite/charts-spatial/styles.css';

function mountChart(host: HTMLElement) {
  const chart = createSpatialChart(host, {
    accessibleLabel: 'Five elevation samples',
    series: [{
      id: 'scan', name: 'Elevation', type: 'scatter',
      data: [
        { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
        { x: 0.5, y: 0.5, z: 1 },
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
import { createSpatialChart } from '@fae-suite/charts-spatial';
import '@fae-suite/charts-spatial/styles.css';

function mountChart(host: HTMLElement) {
  const chart = createSpatialChart(host, {
    accessibleLabel: 'Five elevation samples',
    series: [{
      id: 'scan', name: 'Elevation', type: 'scatter',
      data: [
        { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
        { x: 0.5, y: 0.5, z: 1 },
      ],
    }],
  });
  return () => chart.dispose();
}

@Component({
  selector: 'scan-chart',
  standalone: true,
  template: '<div #host style="position: relative; height: 24rem"></div>',
})
export class ScanChart {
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
<scan-chart></scan-chart>
<script type="module" src="./main.ts"></script>
```

```ts
import { createSpatialChart } from '@fae-suite/charts-spatial';
import '@fae-suite/charts-spatial/styles.css';

function mountChart(host: HTMLElement) {
  const chart = createSpatialChart(host, {
    accessibleLabel: 'Five elevation samples',
    series: [{
      id: 'scan', name: 'Elevation', type: 'scatter',
      data: [
        { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 }, { x: 1, y: 1, z: 0 },
        { x: 0.5, y: 0.5, z: 1 },
      ],
    }],
  });
  return () => chart.dispose();
}

class ScanChart extends HTMLElement {
  private dispose?: () => void;
  connectedCallback() {
    this.style.cssText = 'display: block; position: relative; height: 24rem';
    this.dispose = mountChart(this);
  }
  disconnectedCallback() { this.dispose?.(); }
}

customElements.define('scan-chart', ScanChart);
```

</details>

[Spatial scatter guide](https://github.com/1F43/fae-suite-showcase/blob/main/charts/docs/spatial.md)

## License

[MIT](LICENSE)
