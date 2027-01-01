/** Resolves suite versions for release testing and packaging before npm ci. */

import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const scope = '@fae-suite/core'.split('/')[0] + '/';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const lockFile = 'package-lock.json';
const originalLock = readFileSync(lockFile, 'utf8');
const locked = JSON.parse(originalLock).packages;

async function latestVersion(name) {
  const response = await fetch('https://registry.npmjs.org/' + name.replace('/', '%2F'), {
    headers: { Accept: 'application/vnd.npm.install-v1+json', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw Error('Cannot check ' + name + ': registry returned ' + response.status);
  const { versions } = await response.json();
  const stable = Object.keys(versions).filter(version => /^\d+\.\d+\.\d+$/.test(version));
  if (!stable.length) throw Error('No stable release for ' + name);
  return stable.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
}

const manifest = read('package.json');
const names = Object.keys(manifest.devDependencies)
  .filter(name => name.startsWith(scope));
const versions = Object.fromEntries(await Promise.all(names.map(async name => [name, await latestVersion(name)])));
const entries = Object.entries(versions);

function upToDate(packages) {
  if (entries.some(([name, version]) => packages['node_modules/' + name]?.version !== version)) return false;
  return Object.entries(packages).every(([path, pkg]) => {
    const name = path.split('node_modules/').at(-1);
    return !Object.hasOwn(versions, name) || pkg.version === versions[name];
  });
}

function checkLock(packages) {
  if (!upToDate(packages)) throw Error('Could not resolve a single current version of each suite package.');
  for (const path of new Set([...Object.keys(locked), ...Object.keys(packages)])) {
    if (!path.includes('node_modules/') || path.split('node_modules/').at(-1).startsWith(scope)) continue;
    if (packages[path]?.version !== locked[path]?.version) {
      throw Error('Update would change locked dependency ' + path);
    }
  }
}

function refresh() {
  // The chart packages build together. Only the shared external dependency comes from npm.
  const files = ['package.json', 'packages/cartesian/package.json', 'packages/spatial/package.json'];
  const originals = new Map(files.map(file => [file, readFileSync(file, 'utf8')]));
  try {
    for (const [file, source] of originals) {
      const pkg = JSON.parse(source);
      const deps = file === 'package.json' ? pkg.devDependencies : pkg.dependencies;
      for (const [name, version] of entries) {
        if (deps[name]) deps[name] = (deps[name].startsWith('^') ? '^' : '') + version;
      }
      writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
    }
    execSync('npm install --package-lock-only --ignore-scripts --no-audit --no-fund --prefer-online', { stdio: 'inherit' });
    checkLock(read(lockFile).packages);
  } catch (error) {
    for (const [file, source] of originals) writeFileSync(file, source);
    writeFileSync(lockFile, originalLock);
    throw error;
  }
}

if (!upToDate(locked)) refresh();
console.log(entries.map(([name, version]) => name + '@' + version).join(', '));
