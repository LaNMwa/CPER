/* Isolated Browser Web Worker for C++17 WASM compilation & WASI execution (FR-RUN-01..03).
 * Loaded lazily ONLY inside the problem/contest workspace (NFR-03).
 * No network, no host filesystem, no cookie/storage access inside user WASM execution.
 */

const VIRTUAL_BITS_STDCPP_H = `#pragma once
#include <algorithm>
#include <array>
#include <bitset>
#include <cassert>
#include <cctype>
#include <cerrno>
#include <cfenv>
#include <cfloat>
#include <chrono>
#include <cinttypes>
#include <climits>
#include <cmath>
#include <complex>
#include <cstdarg>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <cwchar>
#include <cwctype>
#include <deque>
#include <functional>
#include <iomanip>
#include <ios>
#include <iosfwd>
#include <iostream>
#include <istream>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <numeric>
#include <optional>
#include <ostream>
#include <queue>
#include <random>
#include <regex>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <streambuf>
#include <string>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <valarray>
#include <variant>
#include <vector>
`;

const CPER_RT_GUARD_CPP = `
#include <stdint.h>
extern "C" void* __real_sbrk(intptr_t inc);
extern "C" __attribute__((import_module("wasi_snapshot_preview1"), import_name("proc_exit"), noreturn))
void __cper_wasi_proc_exit(uint32_t code);
extern "C" void* __wrap_sbrk(intptr_t inc) {
    void* res = __real_sbrk(inc);
    if (res == (void*)-1 && inc > 0) {
        __cper_wasi_proc_exit(137);
    }
    return res;
}
`;

const ERRNO_SUCCESS = 0;
const ERRNO_ACCES = 2;
const ERRNO_BADF = 8;
const ERRNO_INVAL = 28;
const ERRNO_NOSYS = 52;
const ERRNO_SPIPE = 70;

class WasiProcExit extends Error {
  constructor(code) {
    super(`Exited with ${code}`);
    this.code = code >>> 0;
  }
}

class WasiOutputLimitError extends Error {
  constructor(stream, limitBytes) {
    super(`${stream} exceeded ${limitBytes} bytes`);
    this.stream = stream;
  }
}

let cachedClangPromise = null;
let cachedBundleUrl = null;

async function getClang(bundleUrl) {
  const resolved = new URL(bundleUrl || '/vendor/yowasp-clang/bundle.js', self.location.origin).href;
  if (!cachedClangPromise || cachedBundleUrl !== resolved) {
    cachedBundleUrl = resolved;
    cachedClangPromise = import(resolved);
  }
  return cachedClangPromise;
}

async function runWasiBinary({ wasmBytes, stdin, maxStdoutBytes, maxStderrBytes, maxMemoryBytes }) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const stdinBytes = encoder.encode(stdin);
  let stdinOffset = 0;

  const stdoutChunks = [];
  const stderrChunks = [];
  let stdoutTotal = 0;
  let stderrTotal = 0;

  const argsEncoded = [encoder.encode('main.wasm\0')];
  const envEncoded = [encoder.encode('ONLINE_JUDGE=1\0')];

  let wasmMemory = null;
  const view = () => new DataView(wasmMemory.buffer);
  const bytes = () => new Uint8Array(wasmMemory.buffer);

  const baseImports = {
    args_sizes_get(argcPtr, argvBufSizePtr) {
      const dv = view();
      dv.setUint32(argcPtr, argsEncoded.length, true);
      dv.setUint32(argvBufSizePtr, argsEncoded.reduce((s, a) => s + a.byteLength, 0), true);
      return ERRNO_SUCCESS;
    },
    args_get(argvPtr, argvBufPtr) {
      const dv = view();
      const mem = bytes();
      let off = argvBufPtr;
      for (let i = 0; i < argsEncoded.length; i++) {
        dv.setUint32(argvPtr + i * 4, off, true);
        mem.set(argsEncoded[i], off);
        off += argsEncoded[i].byteLength;
      }
      return ERRNO_SUCCESS;
    },
    environ_sizes_get(cntPtr, sizePtr) {
      const dv = view();
      dv.setUint32(cntPtr, envEncoded.length, true);
      dv.setUint32(sizePtr, envEncoded.reduce((s, e) => s + e.byteLength, 0), true);
      return ERRNO_SUCCESS;
    },
    environ_get(envPtr, bufPtr) {
      const dv = view();
      const mem = bytes();
      let off = bufPtr;
      for (let i = 0; i < envEncoded.length; i++) {
        dv.setUint32(envPtr + i * 4, off, true);
        mem.set(envEncoded[i], off);
        off += envEncoded[i].byteLength;
      }
      return ERRNO_SUCCESS;
    },
    clock_res_get(_id, resPtr) {
      view().setBigUint64(resPtr, 1_000_000n, true);
      return ERRNO_SUCCESS;
    },
    clock_time_get(id, _prec, timePtr) {
      const ms = id === 0 ? Date.now() : performance.now();
      view().setBigUint64(timePtr, BigInt(Math.floor(ms * 1_000_000)), true);
      return ERRNO_SUCCESS;
    },
    fd_fdstat_get(fd, statPtr) {
      if (fd < 0 || fd > 2) return ERRNO_BADF;
      const dv = view();
      bytes().fill(0, statPtr, statPtr + 24);
      dv.setUint8(statPtr, 2);
      dv.setBigUint64(statPtr + 8, fd === 0 ? 2n : 64n, true);
      return ERRNO_SUCCESS;
    },
    fd_fdstat_set_flags(fd) {
      return fd >= 0 && fd <= 2 ? ERRNO_SUCCESS : ERRNO_BADF;
    },
    fd_prestat_get() {
      return ERRNO_BADF;
    },
    fd_prestat_dir_name() {
      return ERRNO_BADF;
    },
    fd_close(fd) {
      return fd >= 0 && fd <= 2 ? ERRNO_SUCCESS : ERRNO_BADF;
    },
    fd_seek(fd) {
      return fd >= 0 && fd <= 2 ? ERRNO_SPIPE : ERRNO_BADF;
    },
    fd_read(fd, iovsPtr, iovsLen, nreadPtr) {
      if (fd !== 0) return ERRNO_BADF;
      const dv = view();
      const mem = bytes();
      let total = 0;
      for (let i = 0; i < iovsLen; i++) {
        const ptr = dv.getUint32(iovsPtr + i * 8, true);
        const len = dv.getUint32(iovsPtr + i * 8 + 4, true);
        if (!len) continue;
        const rem = stdinBytes.byteLength - stdinOffset;
        if (rem <= 0) break;
        const n = Math.min(len, rem);
        mem.set(stdinBytes.subarray(stdinOffset, stdinOffset + n), ptr);
        stdinOffset += n;
        total += n;
        if (n < len) break;
      }
      dv.setUint32(nreadPtr, total, true);
      return ERRNO_SUCCESS;
    },
    fd_write(fd, iovsPtr, iovsLen, nwrittenPtr) {
      if (fd !== 1 && fd !== 2) return ERRNO_BADF;
      const dv = view();
      const mem = bytes();
      let total = 0;
      for (let i = 0; i < iovsLen; i++) {
        const ptr = dv.getUint32(iovsPtr + i * 8, true);
        const len = dv.getUint32(iovsPtr + i * 8 + 4, true);
        if (!len) continue;
        const slice = mem.slice(ptr, ptr + len);
        if (fd === 1) {
          stdoutTotal += slice.byteLength;
          if (stdoutTotal > maxStdoutBytes) {
            const keep = slice.byteLength - (stdoutTotal - maxStdoutBytes);
            if (keep > 0) stdoutChunks.push(slice.subarray(0, keep));
            throw new WasiOutputLimitError('stdout', maxStdoutBytes);
          }
          stdoutChunks.push(slice);
        } else {
          stderrTotal += slice.byteLength;
          if (stderrTotal > maxStderrBytes) {
            const keep = slice.byteLength - (stderrTotal - maxStderrBytes);
            if (keep > 0) stderrChunks.push(slice.subarray(0, keep));
            throw new WasiOutputLimitError('stderr', maxStderrBytes);
          }
          stderrChunks.push(slice);
        }
        total += slice.byteLength;
      }
      dv.setUint32(nwrittenPtr, total, true);
      return ERRNO_SUCCESS;
    },
    path_open() {
      return ERRNO_ACCES;
    },
    random_get(ptr, len) {
      if (len < 0 || len > 65536) return ERRNO_INVAL;
      self.crypto.getRandomValues(bytes().subarray(ptr, ptr + len));
      return ERRNO_SUCCESS;
    },
    sched_yield() {
      return ERRNO_SUCCESS;
    },
    proc_exit(code) {
      throw new WasiProcExit(code);
    },
  };

  const wasiImport = new Proxy(baseImports, {
    get(target, prop) {
      return Object.prototype.hasOwnProperty.call(target, prop) ? target[prop] : () => ERRNO_NOSYS;
    },
  });

  const decodeAll = (chunks) => {
    const len = chunks.reduce((s, c) => s + c.byteLength, 0);
    const out = new Uint8Array(len);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.byteLength;
    }
    return decoder.decode(out);
  };

  const mod = await WebAssembly.compile(wasmBytes);
  const instance = await WebAssembly.instantiate(mod, { wasi_snapshot_preview1: wasiImport });
  wasmMemory = instance.exports.memory;

  const t0 = performance.now();
  try {
    instance.exports._start();
    return {
      status: 'OK',
      stdout: decodeAll(stdoutChunks),
      stderr: decodeAll(stderrChunks),
      exitCode: 0,
      elapsedMs: Math.round(performance.now() - t0),
    };
  } catch (err) {
    const elapsedMs = Math.round(performance.now() - t0);
    const stdout = decodeAll(stdoutChunks);
    const stderr = decodeAll(stderrChunks);

    if (err instanceof WasiProcExit) {
      if (err.code === 0) return { status: 'OK', stdout, stderr, exitCode: 0, elapsedMs };
      const isOomExit =
        err.code === 137 ||
        Boolean(wasmMemory && wasmMemory.buffer.byteLength >= Math.floor(maxMemoryBytes * 0.88));
      return {
        status: isOomExit ? 'MEMORY_LIMIT' : 'RE',
        stdout,
        stderr:
          stderr ||
          (isOomExit
            ? `[記憶體超過本機上限 ${Math.round(maxMemoryBytes / 1048576)} MiB]`
            : `程式非正常結束（exit code ${err.code}）`),
        exitCode: err.code,
        elapsedMs,
      };
    }
    if (err instanceof WasiOutputLimitError) {
      return {
        status: 'OUTPUT_LIMIT',
        stdout,
        stderr: stderr + (stderr ? '\n' : '') + `[${err.stream} 超過本機輸出上限 ${Math.round(maxStdoutBytes / 1024)} KiB]`,
        exitCode: -1,
        elapsedMs,
      };
    }
    const nearCeiling =
      err instanceof RangeError ||
      Boolean(wasmMemory && wasmMemory.buffer.byteLength >= Math.floor(maxMemoryBytes * 0.88));
    return {
      status: nearCeiling ? 'MEMORY_LIMIT' : 'RE',
      stdout,
      stderr:
        stderr +
        (stderr ? '\n' : '') +
        (nearCeiling
          ? `[記憶體超過本機上限 ${Math.round(maxMemoryBytes / 1048576)} MiB]`
          : `[Runtime Error: ${err instanceof Error ? err.message : String(err)}]`),
      exitCode: -1,
      elapsedMs,
    };
  }
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'warmup') {
    try {
      const clang = await getClang(msg.bundleUrl);
      // Trigger trivial -v invocation so WASM & sysroot tar are fetched & cached
      await clang.runClang(['clang++', '--version'], {}, {
        fetchProgress: ({ totalLength, doneLength }) => {
          const pct = totalLength > 0 ? Math.min(100, Math.round((doneLength / totalLength) * 100)) : 0;
          self.postMessage({
            type: 'progress',
            id: msg.id,
            progress: {
              phase: 'downloading',
              percent: pct,
              message: `正在載入 WASM C++17 編譯器（${pct}%）…`,
            },
          });
        },
      });
      self.postMessage({ type: 'warmed', id: msg.id, version: clang.version || 'clang-wasm' });
    } catch (err) {
      self.postMessage({
        type: 'error',
        id: msg.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === 'run') {
    const { id, request, bundleUrl } = msg;
    const limits = request.limits;
    const decoder = new TextDecoder();
    try {
      const clang = await getClang(bundleUrl);
      let compileStderr = '';
      const compileStart = performance.now();

      self.postMessage({
        type: 'progress',
        id,
        progress: { phase: 'compiling', message: '正在編譯 C++17 程式（WASM Worker）…' },
      });

      let outTree;
      try {
        outTree = await clang.runClang(
          [
            'clang++',
            '-std=c++17',
            '-O2',
            '-fno-exceptions',
            '-Wall',
            '-Wextra',
            '-DONLINE_JUDGE',
            '-isystem',
            '/compat',
            `-Wl,--max-memory=${limits.maxMemoryBytes}`,
            '-Wl,--wrap=sbrk',
            'main.cpp',
            '__cper_rt.cpp',
            '-o',
            'main.wasm',
          ],
          {
            compat: { bits: { 'stdc++.h': VIRTUAL_BITS_STDCPP_H } },
            '__cper_rt.cpp': CPER_RT_GUARD_CPP,
            'main.cpp': request.source,
          },
          {
            stderr: (chunk) => {
              if (chunk && compileStderr.length < limits.maxStderrBytes) {
                compileStderr += decoder.decode(chunk, { stream: true });
              }
            },
            fetchProgress: ({ totalLength, doneLength }) => {
              const pct = totalLength > 0 ? Math.min(100, Math.round((doneLength / totalLength) * 100)) : 0;
              if (totalLength > 0 && doneLength >= totalLength) {
                self.postMessage({
                  type: 'progress',
                  id,
                  progress: {
                    phase: 'compiling',
                    percent: 100,
                    message: '編譯器載入完成，正在編譯 C++17 程式（WASM Worker）…',
                  },
                });
              } else {
                self.postMessage({
                  type: 'progress',
                  id,
                  progress: {
                    phase: 'downloading',
                    percent: pct,
                    message: `正在下載並快取 WASM 編譯器資源（${pct}%）…`,
                  },
                });
              }
            },
          }
        );
      } catch (compileErr) {
        const compileElapsedMs = Math.round(performance.now() - compileStart);
        self.postMessage({
          type: 'result',
          id,
          result: {
            status: 'CE',
            stdout: '',
            stderr: '',
            compileOutput: compileStderr.trim() || (compileErr instanceof Error ? compileErr.message : String(compileErr)),
            elapsedMs: 0,
            compileElapsedMs,
            provider: `@yowasp/clang (${clang.version || 'wasm'})`,
            environment: 'Browser Web Worker + WASI Sandbox (C++17, -O2, -fno-exceptions)',
          },
        });
        return;
      }

      const compileElapsedMs = Math.round(performance.now() - compileStart);
      const wasmBytes = outTree['main.wasm'];
      if (!(wasmBytes instanceof Uint8Array)) {
        self.postMessage({
          type: 'result',
          id,
          result: {
            status: 'CE',
            stdout: '',
            stderr: '',
            compileOutput: compileStderr.trim() || '未產生 WebAssembly 輸出檔。',
            elapsedMs: 0,
            compileElapsedMs,
            provider: `@yowasp/clang (${clang.version || 'wasm'})`,
            environment: 'Browser Web Worker + WASI Sandbox',
          },
        });
        return;
      }

      // Notify main thread that compilation finished and user binary execution is starting!
      self.postMessage({
        type: 'progress',
        id,
        progress: { phase: 'running', message: '正在執行自訂測資（上限 3 秒 / 128 MiB）…' },
      });

      const execRes = await runWasiBinary({
        wasmBytes,
        stdin: request.stdin,
        maxStdoutBytes: limits.maxStdoutBytes,
        maxStderrBytes: limits.maxStderrBytes,
        maxMemoryBytes: limits.maxMemoryBytes,
      });

      self.postMessage({
        type: 'result',
        id,
        result: {
          status: execRes.status,
          stdout: execRes.stdout,
          stderr: execRes.stderr,
          compileOutput: compileStderr.trim(),
          elapsedMs: execRes.elapsedMs,
          compileElapsedMs,
          exitCode: execRes.exitCode,
          provider: `@yowasp/clang (${clang.version || 'wasm'})`,
          environment: 'Browser Web Worker + WASI Sandbox (C++17, -O2, 128 MiB cap)',
        },
      });
    } catch (err) {
      self.postMessage({
        type: 'result',
        id,
        result: {
          status: 'UNAVAILABLE',
          stdout: '',
          stderr: err instanceof Error ? err.message : String(err),
          compileOutput: '',
          elapsedMs: 0,
          provider: '@yowasp/clang',
          environment: 'Browser Web Worker',
        },
      });
    }
  }
};
