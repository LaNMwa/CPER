import { VIRTUAL_BITS_STDCPP_H } from './gnu-compat-headers';
import {
  DEFAULT_RUNNER_LIMITS,
  type CompilerProgress,
  type RunRequest,
  type RunResult,
  type RunnerLimits,
} from './types';
import { executeWasiModule } from './wasi-sandbox';

export interface YoWaspClangModule {
  version?: string;
  Exit: new (code: number) => Error & { code: number };
  runClang: (
    args: string[],
    files: Record<string, unknown>,
    options?: {
      stderr?: (bytes: Uint8Array | null) => void;
      stdout?: (bytes: Uint8Array | null) => void;
      fetchProgress?: (ev: { source: object; totalLength: number; doneLength: number }) => void;
    }
  ) => Promise<Record<string, unknown>>;
}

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

export async function compileAndRunWithYoWasp(params: {
  clangModule: YoWaspClangModule;
  request: RunRequest;
  environmentLabel: string;
  onProgress?: (progress: CompilerProgress) => void;
}): Promise<RunResult> {
  const limits: RunnerLimits = { ...DEFAULT_RUNNER_LIMITS, ...(params.request.limits ?? {}) };
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const sourceBytes = encoder.encode(params.request.source).byteLength;
  if (!params.request.source.trim()) {
    return {
      status: 'CE',
      stdout: '',
      stderr: '',
      compileOutput: 'error: 程式碼為空，請輸入 C++17 原始碼。',
      elapsedMs: 0,
      provider: '@yowasp/clang',
      environment: params.environmentLabel,
    };
  }
  if (sourceBytes > limits.maxSourceBytes) {
    return {
      status: 'CE',
      stdout: '',
      stderr: '',
      compileOutput: `error: 原始碼大小 (${sourceBytes} bytes) 超過本機上限 ${limits.maxSourceBytes} bytes (64 KiB)。`,
      elapsedMs: 0,
      provider: '@yowasp/clang',
      environment: params.environmentLabel,
    };
  }

  const stdinBytes = encoder.encode(params.request.stdin).byteLength;
  if (stdinBytes > limits.maxStdinBytes) {
    return {
      status: 'CE',
      stdout: '',
      stderr: '',
      compileOutput: `error: 自訂測資輸入 (${stdinBytes} bytes) 超過本機上限 ${limits.maxStdinBytes} bytes (64 KiB)。`,
      elapsedMs: 0,
      provider: '@yowasp/clang',
      environment: params.environmentLabel,
    };
  }

  let compileStderr = '';
  const compileStart = performance.now();

  params.onProgress?.({
    phase: 'compiling',
    message: '正在以 Clang C++17 (WASM) 編譯程式…',
  });

  let outTree: Record<string, unknown>;
  try {
    outTree = await params.clangModule.runClang(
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
        compat: {
          bits: {
            'stdc++.h': VIRTUAL_BITS_STDCPP_H,
          },
        },
        '__cper_rt.cpp': CPER_RT_GUARD_CPP,
        'main.cpp': params.request.source,
      },
      {
        stderr: (chunk) => {
          if (chunk && compileStderr.length < limits.maxStderrBytes) {
            compileStderr += decoder.decode(chunk, { stream: true });
          }
        },
        fetchProgress: ({ totalLength, doneLength }) => {
          const pct = totalLength > 0 ? Math.min(100, Math.round((doneLength / totalLength) * 100)) : 0;
          params.onProgress?.({
            phase: 'downloading',
            percent: pct,
            message: `正在載入 WASM C++17 編譯工具鏈（${pct}%）…首次載入後將由瀏覽器快取`,
          });
        },
      }
    );
  } catch (err) {
    const compileElapsedMs = Math.round(performance.now() - compileStart);
    const msg = compileStderr.trim() || (err instanceof Error ? err.message : String(err));
    return {
      status: 'CE',
      stdout: '',
      stderr: '',
      compileOutput: msg,
      elapsedMs: 0,
      compileElapsedMs,
      provider: '@yowasp/clang',
      environment: params.environmentLabel,
    };
  }

  const compileElapsedMs = Math.round(performance.now() - compileStart);
  const wasmArtifact = outTree['main.wasm'];
  if (!(wasmArtifact instanceof Uint8Array)) {
    return {
      status: 'CE',
      stdout: '',
      stderr: '',
      compileOutput: compileStderr.trim() || '編譯未產生 WebAssembly 執行檔。',
      elapsedMs: 0,
      compileElapsedMs,
      provider: '@yowasp/clang',
      environment: params.environmentLabel,
    };
  }

  params.onProgress?.({
    phase: 'running',
    message: '正在隔離 WASI Worker 執行測資…',
  });

  const execRes = await executeWasiModule({
    wasmBytes: wasmArtifact,
    stdin: params.request.stdin,
    maxStdoutBytes: limits.maxStdoutBytes,
    maxStderrBytes: limits.maxStderrBytes,
    maxMemoryBytes: limits.maxMemoryBytes,
  });

  return {
    status: execRes.status,
    stdout: execRes.stdout,
    stderr: execRes.stderr,
    compileOutput: compileStderr.trim(),
    elapsedMs: execRes.elapsedMs,
    compileElapsedMs,
    exitCode: execRes.exitCode,
    provider: '@yowasp/clang',
    environment: params.environmentLabel,
  };
}
