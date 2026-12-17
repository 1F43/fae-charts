# Charts Core

Store samples, calculate scales and coordinate chart interactions. This package has no runtime dependencies. To draw a chart, start with [Cartesian](https://www.npmjs.com/package/@fae-suite/charts-cartesian) or [Spatial](https://www.npmjs.com/package/@fae-suite/charts-spatial).

| npm | pnpm | Yarn | Bun |
| --- | --- | --- | --- |
| `npm install @fae-suite/charts-core` | `pnpm add @fae-suite/charts-core` | `yarn add @fae-suite/charts-core` | `bun add @fae-suite/charts-core` |

## Show the latest reading

The buffer retains the last 3,600 readings.

<details>
<summary>TypeScript</summary>

```html
<div id="reading"></div>
<script type="module" src="./main.ts"></script>
```

```ts
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';

const host = document.querySelector<HTMLElement>('#reading')!;
const temperature = new NumericSeriesBuffer(3600);
const stop = temperature.subscribe(() => {
  host.textContent = String(temperature.getSnapshot().yValues.at(-1));
});
temperature.append(Date.UTC(2026, 0, 1), 17.5);
export const dispose = () => { stop(); temperature.dispose(); host.textContent = ''; };
```

</details>

<details>
<summary>React</summary>

```tsx
import { useEffect, useRef } from 'react';
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';

function showReading(host: HTMLElement) {
  const temperature = new NumericSeriesBuffer(3600);
  const stop = temperature.subscribe(() => {
    host.textContent = String(temperature.getSnapshot().yValues.at(-1));
  });
  temperature.append(Date.UTC(2026, 0, 1), 17.5);
  return () => { stop(); temperature.dispose(); host.textContent = ''; };
}

export default function LatestReading() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => showReading(host.current!), []);
  return <div ref={host} />;
}
```

</details>

<details>
<summary>Vue</summary>

```vue
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';

function showReading(host: HTMLElement) {
  const temperature = new NumericSeriesBuffer(3600);
  const stop = temperature.subscribe(() => {
    host.textContent = String(temperature.getSnapshot().yValues.at(-1));
  });
  temperature.append(Date.UTC(2026, 0, 1), 17.5);
  return () => { stop(); temperature.dispose(); host.textContent = ''; };
}

const host = ref<HTMLDivElement>();
let dispose: (() => void) | undefined;
onMounted(() => { dispose = showReading(host.value!); });
onBeforeUnmount(() => dispose?.());
</script>

<template><div ref="host"></div></template>
```

</details>

<details>
<summary>Angular</summary>

```ts
import { Component, ElementRef, ViewChild } from '@angular/core';
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';

function showReading(host: HTMLElement) {
  const temperature = new NumericSeriesBuffer(3600);
  const stop = temperature.subscribe(() => {
    host.textContent = String(temperature.getSnapshot().yValues.at(-1));
  });
  temperature.append(Date.UTC(2026, 0, 1), 17.5);
  return () => { stop(); temperature.dispose(); host.textContent = ''; };
}

@Component({
  selector: 'latest-reading',
  standalone: true,
  template: '<div #host></div>',
})
export class LatestReading {
  @ViewChild('host') host!: ElementRef<HTMLDivElement>;
  private dispose?: () => void;
  ngAfterViewInit() { this.dispose = showReading(this.host.nativeElement); }
  ngOnDestroy() { this.dispose?.(); }
}
```

</details>

<details>
<summary>Web Components</summary>

```html
<latest-reading></latest-reading>
<script type="module" src="./main.ts"></script>
```

```ts
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';

function showReading(host: HTMLElement) {
  const temperature = new NumericSeriesBuffer(3600);
  const stop = temperature.subscribe(() => {
    host.textContent = String(temperature.getSnapshot().yValues.at(-1));
  });
  temperature.append(Date.UTC(2026, 0, 1), 17.5);
  return () => { stop(); temperature.dispose(); host.textContent = ''; };
}

class LatestReading extends HTMLElement {
  private dispose?: () => void;
  connectedCallback() { this.dispose = showReading(this); }
  disconnectedCallback() { this.dispose?.(); }
}

customElements.define('latest-reading', LatestReading);
```

</details>

[Interaction tools](https://1f43.github.io/fae-suite-showcase/charts/#box-zoom-brush-and-lasso) · [Examples](https://1f43.github.io/fae-suite-showcase/charts/#explore-the-examples) · [MIT](LICENSE)
