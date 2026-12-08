#!/usr/bin/env node
/**
 * Builds a pure static export (`out/`) ready for GitHub Pages (`actions/upload-pages-artifact`).
 *
 * - Keeps normal Node/Vercel `npm run build` compact (`force-dynamic` on `[id]` routes).
 * - Temporarily stashes server-only routes (`src/app/api`, `src/app/auth`, `src/app/contest/[id]`)
 *   and injects `generateStaticParams` into the 3 catalog `[id]` pages ONLY during static export,
 *   restoring every file unconditionally in `finally`.
 * - Writes `out/.nojekyll` and asserts zero colons (`:`) exist in generated filenames.
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const stashRoot = path.join(root, '.pages-stash');
const serverOnlyRelPaths = ['src/app/api', 'src/app/auth', 'src/app/contest/[id]'];

const dynamicPagePatches = [
  {
    rel: 'src/app/problems/[id]/page.tsx',
    target: "export const dynamic = 'force-dynamic';",
    replacement:
      "export function generateStaticParams() { return getCatalogBundle().problems.map((p) => ({ id: p.id.replace(/:/g, '-') })); }",
  },
  {
    rel: 'src/app/exams/[id]/page.tsx',
    target: "export const dynamic = 'force-dynamic';",
    replacement:
      'export function generateStaticParams() { return getCatalogBundle().exams.map((e) => ({ id: e.date })); }',
  },
  {
    rel: 'src/app/collections/[id]/page.tsx',
    target: "export const dynamic = 'force-dynamic';",
    replacement:
      'export function generateStaticParams() { return Object.keys(getCatalogBundle().collections).map((id) => ({ id })); }',
  },
];

function checkNoColons(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.includes(':')) {
      throw new Error(
        `Colon found in exported filename (incompatible with GitHub Pages): ${path.join(dir, entry.name)}`
      );
    }
    if (entry.isDirectory()) {
      checkNoColons(path.join(dir, entry.name));
    }
  }
}

fs.rmSync(path.join(root, '.next'), { recursive: true, force: true });
fs.rmSync(path.join(root, 'out'), { recursive: true, force: true });
fs.rmSync(stashRoot, { recursive: true, force: true });
fs.mkdirSync(stashRoot, { recursive: true });

execSync('node scripts/prepare_vendor.mjs', { stdio: 'inherit', cwd: root });

const moved = [];
const originalContents = new Map();

try {
  for (const rel of serverOnlyRelPaths) {
    const src = path.join(root, rel);
    if (fs.existsSync(src)) {
      const dst = path.join(stashRoot, rel.replace(/\//g, '__'));
      fs.renameSync(src, dst);
      moved.push({ src, dst });
    }
  }

  for (const patch of dynamicPagePatches) {
    const filePath = path.join(root, patch.rel);
    const original = fs.readFileSync(filePath, 'utf8');
    originalContents.set(filePath, original);
    if (!original.includes(patch.target)) {
      throw new Error(`Expected target not found in ${patch.rel}`);
    }
    fs.writeFileSync(filePath, original.replace(patch.target, patch.replacement), 'utf8');
  }

  execSync('npx next build --webpack', {
    stdio: 'inherit',
    cwd: root,
    env: {
      ...process.env,
      CPER_STATIC_EXPORT: '1',
      NEXT_PUBLIC_STATIC_EXPORT: '1',
    },
  });

  const outDir = path.join(root, 'out');
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
  checkNoColons(outDir);
  console.log('[build_pages] Static GitHub Pages bundle generated cleanly in ./out/');
} finally {
  for (const [filePath, content] of originalContents.entries()) {
    fs.writeFileSync(filePath, content, 'utf8');
  }
  for (const { src, dst } of moved.reverse()) {
    if (fs.existsSync(dst)) {
      fs.mkdirSync(path.dirname(src), { recursive: true });
      fs.renameSync(dst, src);
    }
  }
  fs.rmSync(stashRoot, { recursive: true, force: true });
}
