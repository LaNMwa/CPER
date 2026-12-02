import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const clangSrc = resolve(ROOT, 'node_modules/@yowasp/clang/gen');
const clangDst = resolve(ROOT, 'public/vendor/yowasp-clang');
if (existsSync(clangSrc)) {
  rmSync(clangDst, { recursive: true, force: true });
  mkdirSync(clangDst, { recursive: true });
  cpSync(clangSrc, clangDst, { recursive: true });
  console.log('[prepare_vendor] Copied @yowasp/clang/gen -> public/vendor/yowasp-clang');
}

const monacoSrc = resolve(ROOT, 'node_modules/monaco-editor/min/vs');
const monacoDst = resolve(ROOT, 'public/vendor/monaco/vs');
if (existsSync(monacoSrc)) {
  rmSync(monacoDst, { recursive: true, force: true });
  mkdirSync(monacoDst, { recursive: true });
  cpSync(monacoSrc, monacoDst, { recursive: true });
  console.log('[prepare_vendor] Copied monaco-editor/min/vs -> public/vendor/monaco/vs');
}
