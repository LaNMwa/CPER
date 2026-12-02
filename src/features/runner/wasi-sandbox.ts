/**
 * Minimal, isolated WASI Preview 1 host for running user C++17 WASM binaries.
 * Zero host filesystem access, zero network sockets, strict stdout/stderr/memory caps (FR-RUN-03).
 */

const ERRNO_SUCCESS = 0;
const ERRNO_ACCES = 2;
const ERRNO_BADF = 8;
const ERRNO_INVAL = 28;
const ERRNO_NOSYS = 52;
const ERRNO_SPIPE = 70;

export class WasiProcExit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`Process exited with code ${code}`);
    this.code = code;
  }
}

export class WasiOutputLimitError extends Error {
  readonly stream: 'stdout' | 'stderr';
  constructor(stream: 'stdout' | 'stderr', limitBytes: number) {
    super(`${stream} exceeded limit of ${limitBytes} bytes`);
    this.stream = stream;
  }
}

export interface WasiExecutionResult {
  status: 'OK' | 'RE' | 'OUTPUT_LIMIT' | 'MEMORY_LIMIT';
  stdout: string;
  stderr: string;
  exitCode: number;
  elapsedMs: number;
}

export async function executeWasiModule(params: {
  wasmBytes: Uint8Array;
  stdin: string;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  maxMemoryBytes: number;
}): Promise<WasiExecutionResult> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const stdinBytes = encoder.encode(params.stdin);
  let stdinOffset = 0;

  const stdoutChunks: Uint8Array[] = [];
  const stderrChunks: Uint8Array[] = [];
  let stdoutTotal = 0;
  let stderrTotal = 0;

  const argsEncoded = [encoder.encode('main.wasm\0')];
  const envEncoded = [encoder.encode('ONLINE_JUDGE=1\0')];

  let wasmMemory: WebAssembly.Memory | null = null;
  const view = () => {
    if (!wasmMemory) throw new Error('WASM memory not initialized');
    return new DataView(wasmMemory.buffer);
  };
  const bytes = () => {
    if (!wasmMemory) throw new Error('WASM memory not initialized');
    return new Uint8Array(wasmMemory.buffer);
  };

  const baseImports: Record<string, (...args: number[]) => number> = {
    args_sizes_get(argcPtr: number, argvBufSizePtr: number): number {
      const dv = view();
      dv.setUint32(argcPtr, argsEncoded.length, true);
      dv.setUint32(
        argvBufSizePtr,
        argsEncoded.reduce((acc, a) => acc + a.byteLength, 0),
        true
      );
      return ERRNO_SUCCESS;
    },
    args_get(argvPtr: number, argvBufPtr: number): number {
      const dv = view();
      const mem = bytes();
      let bufOffset = argvBufPtr;
      for (let i = 0; i < argsEncoded.length; i++) {
        dv.setUint32(argvPtr + i * 4, bufOffset, true);
        mem.set(argsEncoded[i], bufOffset);
        bufOffset += argsEncoded[i].byteLength;
      }
      return ERRNO_SUCCESS;
    },
    environ_sizes_get(environCountPtr: number, environBufSizePtr: number): number {
      const dv = view();
      dv.setUint32(environCountPtr, envEncoded.length, true);
      dv.setUint32(
        environBufSizePtr,
        envEncoded.reduce((acc, e) => acc + e.byteLength, 0),
        true
      );
      return ERRNO_SUCCESS;
    },
    environ_get(environPtr: number, environBufPtr: number): number {
      const dv = view();
      const mem = bytes();
      let bufOffset = environBufPtr;
      for (let i = 0; i < envEncoded.length; i++) {
        dv.setUint32(environPtr + i * 4, bufOffset, true);
        mem.set(envEncoded[i], bufOffset);
        bufOffset += envEncoded[i].byteLength;
      }
      return ERRNO_SUCCESS;
    },
    clock_res_get(_clockId: number, resPtr: number): number {
      view().setBigUint64(resPtr, BigInt(1_000_000), true);
      return ERRNO_SUCCESS;
    },
    clock_time_get(clockId: number, _precision: bigint | number, timePtr: number): number {
      const ms = clockId === 0 ? Date.now() : performance.now();
      const ns = BigInt(Math.floor(ms * 1_000_000));
      view().setBigUint64(timePtr, ns, true);
      return ERRNO_SUCCESS;
    },
    fd_fdstat_get(fd: number, statPtr: number): number {
      if (fd < 0 || fd > 2) return ERRNO_BADF;
      const dv = view();
      const mem = bytes();
      mem.fill(0, statPtr, statPtr + 24);
      // filetype 2 = character_device
      dv.setUint8(statPtr, 2);
      // rights_base: fd 0 -> FD_READ (2), fd 1/2 -> FD_WRITE (64)
      dv.setBigUint64(statPtr + 8, fd === 0 ? BigInt(2) : BigInt(64), true);
      return ERRNO_SUCCESS;
    },
    fd_fdstat_set_flags(fd: number): number {
      return fd >= 0 && fd <= 2 ? ERRNO_SUCCESS : ERRNO_BADF;
    },
    fd_prestat_get(): number {
      return ERRNO_BADF;
    },
    fd_prestat_dir_name(): number {
      return ERRNO_BADF;
    },
    fd_close(fd: number): number {
      return fd >= 0 && fd <= 2 ? ERRNO_SUCCESS : ERRNO_BADF;
    },
    fd_seek(fd: number): number {
      return fd >= 0 && fd <= 2 ? ERRNO_SPIPE : ERRNO_BADF;
    },
    fd_read(fd: number, iovsPtr: number, iovsLen: number, nreadPtr: number): number {
      if (fd !== 0) return ERRNO_BADF;
      const dv = view();
      const mem = bytes();
      let totalRead = 0;
      for (let i = 0; i < iovsLen; i++) {
        const bufPtr = dv.getUint32(iovsPtr + i * 8, true);
        const bufLen = dv.getUint32(iovsPtr + i * 8 + 4, true);
        if (bufLen === 0) continue;
        const remaining = stdinBytes.byteLength - stdinOffset;
        if (remaining <= 0) break;
        const toCopy = Math.min(bufLen, remaining);
        mem.set(stdinBytes.subarray(stdinOffset, stdinOffset + toCopy), bufPtr);
        stdinOffset += toCopy;
        totalRead += toCopy;
        if (toCopy < bufLen) break;
      }
      dv.setUint32(nreadPtr, totalRead, true);
      return ERRNO_SUCCESS;
    },
    fd_write(fd: number, iovsPtr: number, iovsLen: number, nwrittenPtr: number): number {
      if (fd !== 1 && fd !== 2) return ERRNO_BADF;
      const dv = view();
      const mem = bytes();
      let totalWritten = 0;
      for (let i = 0; i < iovsLen; i++) {
        const bufPtr = dv.getUint32(iovsPtr + i * 8, true);
        const bufLen = dv.getUint32(iovsPtr + i * 8 + 4, true);
        if (bufLen === 0) continue;
        const slice = mem.slice(bufPtr, bufPtr + bufLen);
        if (fd === 1) {
          stdoutTotal += slice.byteLength;
          if (stdoutTotal > params.maxStdoutBytes) {
            const keep = slice.byteLength - (stdoutTotal - params.maxStdoutBytes);
            if (keep > 0) stdoutChunks.push(slice.subarray(0, keep));
            throw new WasiOutputLimitError('stdout', params.maxStdoutBytes);
          }
          stdoutChunks.push(slice);
        } else {
          stderrTotal += slice.byteLength;
          if (stderrTotal > params.maxStderrBytes) {
            const keep = slice.byteLength - (stderrTotal - params.maxStderrBytes);
            if (keep > 0) stderrChunks.push(slice.subarray(0, keep));
            throw new WasiOutputLimitError('stderr', params.maxStderrBytes);
          }
          stderrChunks.push(slice);
        }
        totalWritten += slice.byteLength;
      }
      dv.setUint32(nwrittenPtr, totalWritten, true);
      return ERRNO_SUCCESS;
    },
    path_open(): number {
      return ERRNO_ACCES;
    },
    random_get(bufPtr: number, bufLen: number): number {
      if (bufLen < 0 || bufLen > 65536) return ERRNO_INVAL;
      const target = bytes().subarray(bufPtr, bufPtr + bufLen);
      globalThis.crypto.getRandomValues(target);
      return ERRNO_SUCCESS;
    },
    sched_yield(): number {
      return ERRNO_SUCCESS;
    },
    proc_exit(code: number): number {
      throw new WasiProcExit(code >>> 0);
    },
  };

  const wasiImport = new Proxy(baseImports, {
    get(target, prop: string) {
      if (Object.prototype.hasOwnProperty.call(target, prop)) {
        return target[prop];
      }
      return () => ERRNO_NOSYS;
    },
  });

  const concatDecode = (chunks: Uint8Array[]): string => {
    const total = chunks.reduce((s, c) => s + c.byteLength, 0);
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return decoder.decode(merged);
  };

  const mod = await WebAssembly.compile(params.wasmBytes as BufferSource);
  const instance = await WebAssembly.instantiate(mod, {
    wasi_snapshot_preview1: wasiImport,
  });
  wasmMemory = instance.exports.memory as WebAssembly.Memory;
  const startFn = instance.exports._start as () => void;

  const t0 = performance.now();
  try {
    startFn();
    const elapsedMs = Math.round(performance.now() - t0);
    return {
      status: 'OK',
      stdout: concatDecode(stdoutChunks),
      stderr: concatDecode(stderrChunks),
      exitCode: 0,
      elapsedMs,
    };
  } catch (err) {
    const elapsedMs = Math.round(performance.now() - t0);
    const stdout = concatDecode(stdoutChunks);
    const stderr = concatDecode(stderrChunks);

    if (err instanceof WasiProcExit) {
      if (err.code === 0) {
        return { status: 'OK', stdout, stderr, exitCode: 0, elapsedMs };
      }
      const isOomExit =
        err.code === 137 ||
        Boolean(wasmMemory && wasmMemory.buffer.byteLength >= Math.floor(params.maxMemoryBytes * 0.88));
      return {
        status: isOomExit ? 'MEMORY_LIMIT' : 'RE',
        stdout,
        stderr:
          stderr ||
          (isOomExit
            ? `[記憶體超過本機上限 ${Math.round(params.maxMemoryBytes / 1048576)} MiB]`
            : `程式非正常結束（exit code ${err.code}）`),
        exitCode: err.code,
        elapsedMs,
      };
    }

    if (err instanceof WasiOutputLimitError) {
      return {
        status: 'OUTPUT_LIMIT',
        stdout,
        stderr:
          stderr +
          (stderr ? '\n' : '') +
          `[${err.stream} 超過本機輸出上限 ${Math.round(params.maxStdoutBytes / 1024)} KiB，已終止執行]`,
        exitCode: -1,
        elapsedMs,
      };
    }

    const nearMemoryCeiling =
      err instanceof RangeError ||
      Boolean(
        wasmMemory && wasmMemory.buffer.byteLength >= Math.floor(params.maxMemoryBytes * 0.88)
      );

    return {
      status: nearMemoryCeiling ? 'MEMORY_LIMIT' : 'RE',
      stdout,
      stderr:
        stderr +
        (stderr ? '\n' : '') +
        (nearMemoryCeiling
          ? `[記憶體超過本機上限 ${Math.round(params.maxMemoryBytes / 1048576)} MiB]`
          : `[Runtime Error: ${err instanceof Error ? err.message : String(err)}]`),
      exitCode: -1,
      elapsedMs,
    };
  }
}
