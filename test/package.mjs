/** Packs the library and checks its published files and entry points in an isolated consumer. */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = path.join(root, '.tmp');
mkdirSync(scratch, { recursive: true });
const consumer = mkdtempSync(path.join(scratch, 'packed-charts-'));
const require = createRequire(import.meta.url);
function npm(cwd, ...args) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd, encoding: 'utf8' });
}
try {
  const dependencies = {};
  const imports = [];
  const dashboard = [];
  const packageNames = [];
  for (const feature of ['core', 'cartesian', 'spatial']) {
    const folder = path.join(root, 'packages', feature);
    const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const packed = JSON.parse(npm(folder, 'pack', '--ignore-scripts', '--json', '--pack-destination', consumer));
    const archive = Array.isArray(packed) ? packed[0] : packed[manifest.name];
    assert.ok(archive.files.some(file => file.path === 'LICENSE'), manifest.name + ' is missing its license');
    assert.equal(archive.files.some(file => file.path.endsWith('/GpuVolume.js')), feature === 'spatial');
    for (const { path: file } of archive.files) {
      if (feature === 'cartesian') assert.doesNotMatch(file, /spatial/i);
      if (file === 'logo.svg') {
        assert.equal(manifest.exports['./logo.svg'], './logo.svg', manifest.name + ' must export its packed logo');
      } else {
        assert.match(file, /^(?:LICENSE$|README\.md$|package\.json$|dist\/.*\.(?:js|d\.ts)$|styles\/.*\.css$)/);
      }
      assert.doesNotMatch(file, /(?:footprint|canvaskit|advanced|trading|financial|\btpo\b|node_modules|__tests__)/i);
    }
    packageNames.push(manifest.name);
    dependencies[manifest.name] = 'file:./' + archive.filename;
    for (const [key, entry] of Object.entries(manifest.exports)) {
      const specifier = key === '.' ? manifest.name : manifest.name + key.slice(1);
      if (typeof entry === 'string') {
        assert.ok(archive.files.some(file => './' + file.path === entry), specifier);
      } else (key.startsWith('./dashboard') ? dashboard : imports).push('import * as entry' + (imports.length + dashboard.length) + ' from ' + JSON.stringify(specifier) + ';');
    }
  }
  writeFileSync(path.join(consumer, 'package.json'), JSON.stringify({ private: true, type: 'module', dependencies }));
  npm(consumer, 'install', '--ignore-scripts', '--no-audit', '--no-fund');
  const lock = JSON.parse(readFileSync(path.join(consumer, 'package-lock.json'), 'utf8'));
  assert.deepEqual(Object.keys(lock.packages).sort(), ['', 'node_modules/@fae-suite/core', 'node_modules/@fae-suite/charts-cartesian', 'node_modules/@fae-suite/charts-core', 'node_modules/@fae-suite/charts-spatial'].sort());
  const code = imports.join('\n');
  writeFileSync(path.join(consumer, 'main.mjs'), code);
  writeFileSync(path.join(consumer, 'main.mts'), code);
  writeFileSync(path.join(consumer, 'tsconfig.json'), JSON.stringify({ compilerOptions: {
    target: 'ES2022', module: 'NodeNext', types: [], strict: true, noEmit: true,
  }, files: ['main.mts'] }));
  execFileSync(process.execPath, ['main.mjs'], { cwd: consumer, stdio: 'inherit' });
  const compiler = path.dirname(require.resolve('typescript/package.json'));
  const files = execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '--listFiles'], { cwd: consumer, encoding: 'utf8' });
  for (const file of files.trim().split(/\r?\n/)) {
    const absolute = path.resolve(consumer, file);
    assert.ok(absolute.startsWith(consumer + path.sep) || absolute.startsWith(compiler + path.sep), file);
  }
  for (const name of ['main.mjs', 'main.mts']) writeFileSync(path.join(consumer, name), [...imports, ...dashboard].join('\n'));
  execFileSync(process.execPath, ['main.mjs'], { cwd: consumer, stdio: 'inherit' });
  const examples = [
    `import { categoryChart, createDashboardChart } from '@fae-suite/charts-cartesian/dashboard';
     const chart = createDashboardChart(document.body, style => ({
       ...categoryChart(['Jan', 'Feb'], [
         { name: 'Sales', values: [4, 7], color: style.accent },
         { name: 'Services', values: [3, 2], color: style.positive },
       ], { stacking: 'total' }),
       animation: false,
     }), { reader: { label: 'Monthly revenue' } });
     chart.instance.getDataURL({ type: 'png', pixelRatio: 2 });
     chart.dispose();`,
    `import { categoryChart } from '@fae-suite/charts-cartesian/dashboard/category';
     import { mountDashboardChart } from '@fae-suite/charts-cartesian/dashboard/modular';
     import '@fae-suite/charts-cartesian/dashboard/category.css';
     mountDashboardChart(document.body, categoryChart(['Open'], [{ name: 'Orders', values: [12] }]));`,
  ];
  for (const name of packageNames) {
    const guide = readFileSync(path.join(consumer, 'node_modules', name, 'README.md'), 'utf8');
    const snippet = guide.match(/<summary>TypeScript<\/summary>(?:(?!<\/details>)[\s\S])*?```ts\r?\n([\s\S]*?)```/);
    assert.ok(snippet, name + ' must include a TypeScript example');
    examples.push(snippet[1]);
  }
  const filesToCheck = ['main.mts'];
  for (const [i, source] of examples.entries()) {
    const filename = 'usage-' + i + '.mts';
    writeFileSync(path.join(consumer, filename), source);
    filesToCheck.push(filename);
  }
  const configFile = path.join(consumer, 'tsconfig.json');
  const config = JSON.parse(readFileSync(configFile, 'utf8'));
  writeFileSync(configFile, JSON.stringify({ ...config, files: filesToCheck }));
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc')], { cwd: consumer, stdio: 'inherit' });
  console.log('All general chart entries resolved from the installed tarballs.');
} finally {
  if (path.dirname(consumer) !== scratch) throw new Error('Unexpected consumer folder');
  rmSync(consumer, { recursive: true, force: true });
}
