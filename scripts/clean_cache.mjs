import { rmSync, statSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, '.next', 'cache');
function bytes(path) {
  try {
    const stat = statSync(path);
    return stat.isDirectory()
      ? readdirSync(path).reduce((total, name) => total + bytes(join(path, name)), 0)
      : stat.size;
  } catch { return 0; }
}
const size = bytes(cache);
rmSync(cache, { recursive: true, force: true });
console.log(`Removed ${(size / 1024 / 1024).toFixed(1)} MiB of Next.js cache. Source, user data and production output retained.`);
