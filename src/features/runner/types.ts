export type RunnerStatus =
  | 'OK'
  | 'CE'
  | 'RE'
  | 'TLE'
  | 'OUTPUT_LIMIT'
  | 'MEMORY_LIMIT'
  | 'CANCELLED'
  | 'UNAVAILABLE';

export interface RunnerLimits {
  maxSourceBytes: number;
  maxStdinBytes: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  compileTimeoutMs: number;
  runTimeoutMs: number;
  maxMemoryBytes: number;
}

export const DEFAULT_RUNNER_LIMITS: RunnerLimits = {
  maxSourceBytes: 65_536, // 64 KiB
  maxStdinBytes: 65_536, // 64 KiB
  maxStdoutBytes: 65_536, // 64 KiB
  maxStderrBytes: 65_536, // 64 KiB
  compileTimeoutMs: 60_000, // 60 s (covers cold LLVM WASM compilation + <bits/stdc++.h>)
  runTimeoutMs: 3_000, // 3 s strict user binary execution cap
  maxMemoryBytes: 134_217_728, // 128 MiB
};

export interface RunRequest {
  source: string;
  stdin: string;
  language?: 'cpp17';
  limits?: Partial<RunnerLimits>;
}

export interface RunResult {
  status: RunnerStatus;
  stdout: string;
  stderr: string;
  compileOutput: string;
  elapsedMs: number;
  compileElapsedMs?: number;
  exitCode?: number;
  provider: string;
  environment: string;
}

export interface CompilerProgress {
  phase: 'idle' | 'downloading' | 'compiling' | 'running' | 'ready' | 'unavailable';
  percent?: number;
  message: string;
}

export type CheckerMode = 'exact' | 'ignore_trailing_ws';

export interface SampleCheckResult {
  verdict: 'Sample Passed' | 'Sample Failed' | 'Special Judge';
  passed: boolean | null;
  normalizedActual: string;
  normalizedExpected: string;
  note: string;
}
