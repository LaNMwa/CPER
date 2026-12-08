import { createReadStream } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const bundles = [
  ['node_modules/@yowasp/clang/gen', 'public/vendor/yowasp-clang'],
  ['node_modules/monaco-editor/min/vs', 'public/vendor/monaco/vs'],
];

async function info(path) {
  try { return await lstat(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
async function digest(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// Reconcile only generated vendor directories. Keep identical files in place so
// every build does not delete/recreate 120 MiB in a synced workspace.
async function mirror(source, destination) {
  const existing = await info(destination);
  if (existing && !existing.isDirectory()) await rm(destination, { force: true });
  await mkdir(destination, { recursive: true });
  const entries = await readdir(source, { withFileTypes: true });
  const names = new Set(entries.map((entry) => entry.name));
  let copied = 0;
  for (const entry of entries) {
    const src = join(source, entry.name);
    const dst = join(destination, entry.name);
    if (entry.isDirectory()) {
      copied += await mirror(src, dst);
    } else if (entry.isFile()) {
      const target = await info(dst);
      if (target?.isFile() && target.size === (await lstat(src)).size) {
        const [a, b] = await Promise.all([digest(src), digest(dst)]);
        if (a === b) continue;
      }
      if (target && !target.isFile()) await rm(dst, { recursive: true, force: true });
      await copyFile(src, dst);
      copied++;
    } else {
      throw new Error(`Unexpected non-regular vendor source: ${src}`);
    }
  }
  for (const name of await readdir(destination)) {
    if (!names.has(name)) await rm(join(destination, name), { recursive: true, force: true });
  }
  return copied;
}

// Fail explicitly before changing either bundle if dependencies are absent.
for (const [source] of bundles) {
  if (!(await info(resolve(ROOT, source)))?.isDirectory()) {
    throw new Error(`Missing ${source}; run npm ci first.`);
  }
}
for (const [source, destination] of bundles) {
  const copied = await mirror(resolve(ROOT, source), resolve(ROOT, destination));
  console.log(`[prepare_vendor] ${destination}: ${copied} files updated; obsolete generated files removed.`);
}
