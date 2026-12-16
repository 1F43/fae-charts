/** Removes prior build output so stale files cannot enter the next package. */

import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = fileURLToPath(new URL('../packages', import.meta.url));
const root = process.cwd();
if (!['core', 'cartesian', 'spatial'].some(name => path.resolve(packages, name) === root)) {
  throw new Error('Run the build from a chart package directory.');
}
rmSync(path.join(root, 'dist'), { recursive: true, force: true });

rmSync(path.join(root, '.cache', 'tsconfig.tsbuildinfo'), { force: true });
