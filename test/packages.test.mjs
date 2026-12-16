/** Checks that Cartesian imports resolve to shared Core implementations and that runtimes isolate invalidation. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { ChartRuntime } from '@fae-suite/charts-core/runtime';
import { NumericSeriesBuffer } from '@fae-suite/charts-core/data';
import { RenderColors } from '@fae-suite/charts-core/rendering';
import { CartesianChartModel } from '@fae-suite/charts-cartesian';
import * as cartesian from '@fae-suite/charts-cartesian';
import * as interactions from '@fae-suite/charts-core/interaction';
import * as rendering from '@fae-suite/charts-core/rendering';
import * as theme from '@fae-suite/charts-core/theme';
import * as tooltip from '@fae-suite/charts-core/tooltip';

test('existing Cartesian imports use the public Core implementations', () => {
  assert.equal(cartesian.CartesianChartInteraction, interactions.CartesianChartInteraction);
  assert.equal(cartesian.createRangeNavigator, interactions.createRangeNavigator);
  assert.equal(cartesian.linkCartesianCharts, interactions.linkChartViews);
  assert.equal(cartesian.Canvas2DRenderContext, rendering.Canvas2DRenderContext);
  assert.equal(cartesian.ChartTooltipController, tooltip.ChartTooltipController);
  assert.equal(cartesian.readChartAppearance, theme.readChartAppearance);
});

test('each runtime invalidates only its own surfaces and colors', () => {
  const a = new ChartRuntime({}), b = new ChartRuntime({});
  const seen = [];
  a.registerSurface({ invalidate(kind) { seen.push(kind); } });
  b.registerSurface({ invalidate() { assert.fail('unrelated runtime'); } });
  assert.ok(a.colors instanceof RenderColors);
  assert.notEqual(a.colors, b.colors);
  a.setTheme({ accent: 'blue' });
  a.dispose();
  a.invalidate('layout');
  assert.deepEqual(seen, ['style']);
});

test('Cartesian renders a series backed by the public numeric buffer', () => {
  const data = new NumericSeriesBuffer(8);
  data.append(10, 2);
  data.append(11, 5);
  const model = new CartesianChartModel({ series: [{ id: 'a', name: 'A', color: '#123456', numericData: data.getSnapshot() }] });
  const lines = [];
  const ctx = new Proxy({}, { get(_, key) {
    if (key === 'measureText') return () => 8;
    if (key === 'drawPath') return points => lines.push(points.length);
    return () => {};
  } });
  try {
    model.renderBase(ctx, 400, 180);
    assert.ok(lines.some(n => n >= 2));
    assert.ok(model.getVisibleDomains());
  } finally { model.dispose(); data.dispose(); }
});

test('Core source, including type imports, stays framework-independent', () => {
  const source = fileURLToPath(new URL('../packages/core/src/', import.meta.url));
  for (const relative of readdirSync(source, { recursive: true })) {
    const file = path.join(source, relative);
    assert.doesNotMatch(relative, /(?:^|[\\/])adapters?(?:[\\/]|$)|\.(?:tsx|jsx|vue|svelte)$/i);
    if (!relative.endsWith('.ts')) continue;
    const imports = ts.preProcessFile(readFileSync(file, 'utf8'), true);
    assert.deepEqual(imports.typeReferenceDirectives, [], relative);
    for (const { fileName } of [...imports.importedFiles, ...imports.referencedFiles]) {
      assert.ok(fileName.startsWith('.'), `${relative} imports ${fileName}`);
      assert.ok(path.resolve(path.dirname(file), fileName).startsWith(source), `${relative} imports ${fileName}`);
    }
  }
});

function collectModules(entry, onExternalImport) {
  const visited = new Set();
  function visit(url) {
    if (visited.has(url)) return;
    visited.add(url);
    const source = readFileSync(fileURLToPath(url), 'utf8');
    for (const [, name] of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)["']([^"']+)["']/g)) {
      if (name.startsWith('.')) visit(new URL(name, url).href);
      else onExternalImport(name, url);
    }
  }
  visit(import.meta.resolve(entry));
  return visited;
}

for (const feature of ['core', 'cartesian', 'spatial']) {
  const manifest = JSON.parse(readFileSync(new URL(`../packages/${feature}/package.json`, import.meta.url), 'utf8'));
  for (const [key, target] of Object.entries(manifest.exports)) {
    if (typeof target === 'string') continue;
    const entry = manifest.name + (key === '.' ? '' : key.slice(1));
    test(`${entry} stays within its runtime dependencies`, () => {
      const visited = collectModules(entry, (dependency, importer) => {
        if (feature !== 'core' && dependency === '@fae-suite/core/scroll') {
          assert.ok(manifest.dependencies['@fae-suite/core']);
          assert.equal(importer, new URL('../packages/'+feature+'/dist/legend.js', import.meta.url).href);
          return;
        }
        assert.ok((feature !== 'core' && /^@fae-suite\/charts-core(?:\/|$)/.test(dependency)),
          `${importer} imports ${dependency}`);
      });
      if (entry === '@fae-suite/charts-cartesian') {
        for (const url of visited) assert.doesNotMatch(url, /\/(dashboard|heatmap|spatial|advanced|tpo|canvaskit)\//i);
        assert.ok(visited.size > 10);
      }
    });
  }
}
