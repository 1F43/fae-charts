import { readFileSync, writeFileSync } from 'node:fs';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const { version } = read('package.json');
const lock = read('package-lock.json');
const core = '@fae-suite/charts-core';
const changes = new Map();

function sync(file, data, target, key) {
  if (target[key] === version) return;
  target[key] = version;
  changes.set(file, data);
}

sync('package-lock.json', lock, lock, 'version');
sync('package-lock.json', lock, lock.packages[''], 'version');
for (const folder of ['core', 'cartesian', 'spatial']) {
  const directory = 'packages/' + folder;
  const file = directory + '/package.json';
  const manifest = read(file);
  const entry = lock.packages[directory];
  sync(file, manifest, manifest, 'version');
  sync('package-lock.json', lock, entry, 'version');
  if (folder !== 'core') {
    sync(file, manifest, manifest.dependencies, core);
    sync('package-lock.json', lock, entry.dependencies, core);
  }
}

if (process.argv.includes('--check') && changes.size) {
  throw new Error('Run npm run version to sync ' + [...changes.keys()].join(', '));
}
for (const [file, data] of changes) {
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}
