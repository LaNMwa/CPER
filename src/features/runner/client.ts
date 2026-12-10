import {
  DEFAULT_RUNNER_LIMITS,
  type CompilerProgress,
  type RunRequest,
  type RunResult,
  type RunnerLimits,
} from './types';
import { withBasePath } from '@/lib/paths';

export interface BrowserCppRunner {
  isSupported(): boolean;
  initialize(onProgress?: (p: CompilerProgress) => void, signal?: AbortSignal): Promise<boolean>;
  run(
    request: RunRequest,
    options?: { signal?: AbortSignal; onProgress?: (p: CompilerProgress) => void }
  ): Promise<RunResult>;
  dispose(): void;
}

const DEFAULT_BUNDLE_URL =
  process.env.NEXT_PUBLIC_CLANG_BUNDLE_URL || withBasePath('/vendor/yowasp-clang/bundle.js');

export function createBrowserCppRunner(bundleUrl: string = DEFAULT_BUNDLE_URL): BrowserCppRunner {
  let worker: Worker | null = null;
  let activeJobReject: ((reason?: unknown) => void) | null = null;
  let seq = 0;

  function isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof window.Worker === 'function' &&
      typeof WebAssembly === 'object' &&
      typeof WebAssembly.compile === 'function'
    );
  }

  function ensureWorker(): Worker {
    if (!worker) {
      worker = new Worker(withBasePath('/workers/cpp-runner.worker.js'), { type: 'module' });
    }
    return worker;
  }

  function resetWorker(): void {
    if (worker) {
      worker.terminate();
      worker = null;
    }
  }

  function dispose(): void {
    resetWorker();
    if (activeJobReject) {
      activeJobReject(new Error('Disposed'));
      activeJobReject = null;
    }
  }

  async function initialize(
    onProgress?: (p: CompilerProgress) => void,
    signal?: AbortSignal
  ): Promise<boolean> {
    if (!isSupported()) {
      onProgress?.({
        phase: 'unavailable',
        message: '此瀏覽器不支援 WebAssembly 或 Web Worker，請下載 .cpp 於本機編譯。',
      });
      return false;
    }
    if (signal?.aborted) return false;

    const w = ensureWorker();
    const jobId = ++seq;

    return new Promise<boolean>((resolve) => {
      const onAbort = () => {
        cleanup();
        resetWorker();
        resolve(false);
      };
      const onMessage = (ev: MessageEvent) => {
        const data = ev.data;
        if (!data || data.id !== jobId) return;
        if (data.type === 'progress') {
          onProgress?.(data.progress as CompilerProgress);
        } else if (data.type === 'warmed') {
          cleanup();
          onProgress?.({ phase: 'ready', percent: 100, message: 'WASM C++17 編譯器已就緒' });
          resolve(true);
        } else if (data.type === 'error') {
          cleanup();
          resetWorker();
          onProgress?.({
            phase: 'unavailable',
            message: `編譯器載入失敗：${String(data.error)}`,
          });
          resolve(false);
        }
      };
      const cleanup = () => {
        w.removeEventListener('message', onMessage);
        signal?.removeEventListener('abort', onAbort);
      };

      w.addEventListener('message', onMessage);
      signal?.addEventListener('abort', onAbort, { once: true });
      w.postMessage({ type: 'warmup', id: jobId, bundleUrl });
    });
  }

  async function run(
    request: RunRequest,
    options?: { signal?: AbortSignal; onProgress?: (p: CompilerProgress) => void }
  ): Promise<RunResult> {
    const limits: RunnerLimits = { ...DEFAULT_RUNNER_LIMITS, ...(request.limits ?? {}) };
    const signal = options?.signal;
    const onProgress = options?.onProgress;

    if (!isSupported()) {
      return {
        status: 'UNAVAILABLE',
        stdout: '',
        stderr: '目前瀏覽器環境不支援 WebAssembly 或 Web Worker。請使用「下載 .cpp」於本機 g++/clang++ 編譯。',
        compileOutput: '',
        elapsedMs: 0,
        provider: 'unavailable',
        environment: 'unsupported-browser',
      };
    }

    if (signal?.aborted) {
      return {
        status: 'CANCELLED',
        stdout: '',
        stderr: '執行已取消。',
        compileOutput: '',
        elapsedMs: 0,
        provider: '@yowasp/clang',
        environment: 'Browser Web Worker',
      };
    }

    const encoder = new TextEncoder();
    if (!request.source.trim()) {
      return {
        status: 'CE',
        stdout: '',
        stderr: '',
        compileOutput: 'error: 程式碼為空，請先輸入 C++17 程式碼。',
        elapsedMs: 0,
        provider: '@yowasp/clang',
        environment: 'Browser Web Worker',
      };
    }
    if (encoder.encode(request.source).byteLength > limits.maxSourceBytes) {
      return {
        status: 'CE',
        stdout: '',
        stderr: '',
        compileOutput: `error: 程式碼超過 ${Math.round(limits.maxSourceBytes / 1024)} KiB 上限。`,
        elapsedMs: 0,
        provider: '@yowasp/clang',
        environment: 'Browser Web Worker',
      };
    }
    if (encoder.encode(request.stdin).byteLength > limits.maxStdinBytes) {
      return {
        status: 'CE',
        stdout: '',
        stderr: '',
        compileOutput: `error: 自訂測資輸入超過 ${Math.round(limits.maxStdinBytes / 1024)} KiB 上限。`,
        elapsedMs: 0,
        provider: '@yowasp/clang',
        environment: 'Browser Web Worker',
      };
    }

    // Terminate any previous hung run so only 1 active worker runs at a time
    if (activeJobReject) {
      resetWorker();
      activeJobReject(new Error('Superseded by new run'));
      activeJobReject = null;
    }

    const w = ensureWorker();
    const jobId = ++seq;

    return new Promise<RunResult>((resolve) => {
      let compileTimer: ReturnType<typeof setTimeout> | null = null;
      let runTimer: ReturnType<typeof setTimeout> | null = null;
      let runPhaseStartedAt: number | null = null;
      let settled = false;

      const clearTimers = () => {
        if (compileTimer) clearTimeout(compileTimer);
        if (runTimer) clearTimeout(runTimer);
        compileTimer = null;
        runTimer = null;
      };

      const finish = (res: RunResult) => {
        if (settled) return;
        settled = true;
        clearTimers();
        w.removeEventListener('message', onMessage);
        w.removeEventListener('error', onError);
        signal?.removeEventListener('abort', onAbort);
        activeJobReject = null;
        resolve(res);
      };

      activeJobReject = () => {
        finish({
          status: 'CANCELLED',
          stdout: '',
          stderr: '執行已取消。',
          compileOutput: '',
          elapsedMs: 0,
          provider: '@yowasp/clang',
          environment: 'Browser Web Worker',
        });
      };

      const armCompileTimer = (ms: number) => {
        if (compileTimer) clearTimeout(compileTimer);
        compileTimer = setTimeout(() => {
          resetWorker();
          onProgress?.({
            phase: 'ready',
            percent: 100,
            message: '編譯逾時（已終止背景 Worker）',
          });
          finish({
            status: 'TLE',
            stdout: '',
            stderr: `編譯超過時間上限（${Math.round(ms / 1000)} 秒），已終止 Worker。`,
            compileOutput: '',
            elapsedMs: ms,
            provider: '@yowasp/clang',
            environment: 'Browser Web Worker (Terminated)',
          });
        }, ms);
      };

      const armRunTimer = () => {
        if (compileTimer) {
          clearTimeout(compileTimer);
          compileTimer = null;
        }
        runPhaseStartedAt = performance.now();
        runTimer = setTimeout(() => {
          const elapsed = runPhaseStartedAt
            ? Math.round(performance.now() - runPhaseStartedAt)
            : limits.runTimeoutMs;
          resetWorker();
          onProgress?.({
            phase: 'ready',
            percent: 100,
            message: `執行逾時（超過 ${(limits.runTimeoutMs / 1000).toFixed(1)} 秒上限，已終止 Worker）`,
          });
          finish({
            status: 'TLE',
            stdout: '',
            stderr: `執行超過時間上限（${(limits.runTimeoutMs / 1000).toFixed(1)} 秒），已強制終止隔離 Worker。`,
            compileOutput: '',
            elapsedMs: elapsed,
            provider: '@yowasp/clang',
            environment: 'Browser Web Worker (Terminated)',
          });
        }, limits.runTimeoutMs);
      };

      const onAbort = () => {
        const elapsed = runPhaseStartedAt ? Math.round(performance.now() - runPhaseStartedAt) : 0;
        resetWorker();
        onProgress?.({
          phase: 'ready',
          percent: 100,
          message: '已取消執行',
        });
        finish({
          status: 'CANCELLED',
          stdout: '',
          stderr: '使用者已手動取消編譯／執行，隔離 Worker 已終止。',
          compileOutput: '',
          elapsedMs: elapsed,
          provider: '@yowasp/clang',
          environment: 'Browser Web Worker (Cancelled)',
        });
      };

      const onError = (err: ErrorEvent) => {
        resetWorker();
        finish({
          status: 'UNAVAILABLE',
          stdout: '',
          stderr: `Worker 發生錯誤：${err.message || '無法載入 WASM 編譯器'}`,
          compileOutput: '',
          elapsedMs: 0,
          provider: '@yowasp/clang',
          environment: 'Browser Web Worker',
        });
      };

      const onMessage = (ev: MessageEvent) => {
        const data = ev.data;
        if (!data || data.id !== jobId) return;
        if (data.type === 'progress') {
          const p = data.progress as CompilerProgress;
          onProgress?.(p);
          if (p.phase === 'downloading') {
            // Keep resetting compile timer while bytes are actively streaming on cold start
            armCompileTimer(Math.max(limits.compileTimeoutMs, 60_000));
          } else if (p.phase === 'compiling') {
            armCompileTimer(limits.compileTimeoutMs);
          } else if (p.phase === 'running') {
            armRunTimer();
          }
        } else if (data.type === 'result') {
          onProgress?.({ phase: 'ready', percent: 100, message: '執行完成' });
          finish(data.result as RunResult);
        }
      };

      w.addEventListener('message', onMessage);
      w.addEventListener('error', onError);
      signal?.addEventListener('abort', onAbort, { once: true });

      armCompileTimer(Math.max(limits.compileTimeoutMs, 60_000));
      w.postMessage({
        type: 'run',
        id: jobId,
        bundleUrl,
        request: {
          source: request.source,
          stdin: request.stdin,
          language: 'cpp17',
          limits,
        },
      });
    });
  }

  return { isSupported, initialize, run, dispose };
}
