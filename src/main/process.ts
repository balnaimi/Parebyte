import { spawn } from "node:child_process";
import { AppError } from "./errors";

export interface ProcessResult {
  stdout: Buffer;
  stderr: string;
  code: number;
}

export interface RunProcessOptions {
  signal?: AbortSignal;
  captureStdout?: boolean;
  onStdoutChunk?: (chunk: Buffer) => void;
  maxStdoutBytes?: number;
  maxStderrChars?: number;
  missingCode?: string;
}

export async function runProcess(
  command: string,
  args: readonly string[],
  options: RunProcessOptions = {},
): Promise<ProcessResult> {
  const {
    signal,
    captureStdout = true,
    onStdoutChunk,
    maxStdoutBytes = 64 * 1024 * 1024,
    maxStderrChars = 200_000,
    missingCode = "binaryMissing",
  } = options;

  if (signal?.aborted) throw new AppError("canceled");

  return new Promise<ProcessResult>((resolve, reject) => {
    let child;
    try {
      child = spawn(command, [...args], {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      reject(new AppError(missingCode, error instanceof Error ? error.message : String(error)));
      return;
    }

    const stdoutChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderr = "";
    let aborted = false;
    let killTimer: NodeJS.Timeout | undefined;
    let settled = false;

    const cleanup = () => {
      if (killTimer) clearTimeout(killTimer);
      signal?.removeEventListener("abort", onAbort);
    };

    const fail = (error: AppError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const onAbort = () => {
      aborted = true;
      if (!child.killed) child.kill("SIGTERM");
      killTimer = setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 1500);
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        fail(new AppError(missingCode, `${command}: ${error.message}`));
      } else {
        fail(new AppError("unknown", error.message));
      }
    });

    child.stdout?.on("data", (chunk: Buffer) => {
      if (captureStdout) {
        stdoutBytes += chunk.length;
        if (stdoutBytes > maxStdoutBytes) {
          child.kill("SIGKILL");
          fail(new AppError("outputTooLarge", `stdout exceeded ${maxStdoutBytes} bytes`));
          return;
        }
        stdoutChunks.push(chunk);
      } else if (onStdoutChunk) {
        onStdoutChunk(chunk);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
      if (stderr.length > maxStderrChars) {
        stderr = stderr.slice(-maxStderrChars);
      }
    });

    child.on("close", (code) => {
      if (settled) return;
      cleanup();
      if (aborted) {
        fail(new AppError("canceled"));
        return;
      }
      settled = true;
      resolve({
        stdout: captureStdout ? Buffer.concat(stdoutChunks) : Buffer.alloc(0),
        stderr: stderr.trim(),
        code: code ?? -1,
      });
    });
  });
}

function ffmpegGlobalArgs(withProgress: boolean): string[] {
  return [
    "-hide_banner",
    "-nostdin",
    "-loglevel",
    "error",
    ...(withProgress ? ["-progress", "pipe:1", "-nostats"] : []),
    "-y",
  ];
}

export interface FfmpegSimpleOptions {
  signal?: AbortSignal;
  captureStdout?: boolean;
  onStdoutChunk?: (chunk: Buffer) => void;
  maxStdoutBytes?: number;
  maxStderrChars?: number;
}

/** Runs ffmpeg without progress parsing. Used for waveform extraction and stream-copy work. */
export async function runFfmpegSimple(
  ffmpegPath: string,
  args: readonly string[],
  options: FfmpegSimpleOptions = {},
): Promise<{ stderr: string; stdout: Buffer }> {
  const fullArgs = [...ffmpegGlobalArgs(false), ...args];
  const result = await runProcess(ffmpegPath, fullArgs, {
    signal: options.signal,
    captureStdout: options.captureStdout ?? !options.onStdoutChunk,
    onStdoutChunk: options.onStdoutChunk,
    maxStdoutBytes: options.maxStdoutBytes,
    maxStderrChars: options.maxStderrChars,
    missingCode: "ffmpegMissing",
  });
  if (result.code !== 0) {
    throw new AppError("ffmpegFailed", result.stderr);
  }
  return { stderr: result.stderr, stdout: result.stdout };
}

export interface FfmpegProgressOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  durationSec?: number;
}

/**
 * Special variant that parses ffmpeg progress from stdout while writing media to files.
 */
export async function runFfmpegWithProgress(
  ffmpegPath: string,
  args: readonly string[],
  options: FfmpegProgressOptions,
): Promise<{ stderr: string }> {
  const fullArgs = [...ffmpegGlobalArgs(true), ...args];
  const durationSec = options.durationSec;
  let pending = "";
  let baseline: number | null = null;
  let lastReported = -1;

  const emitProgress = (raw: number) => {
    const fraction = durationSec && durationSec > 0 ? Math.min(Math.max(raw / durationSec, 0), 1) : 0;
    if (fraction > lastReported + 0.001 || fraction >= 1) {
      lastReported = fraction;
      options.onProgress?.(fraction);
    }
  };

  const handleLine = (line: string) => {
    const separator = line.indexOf("=");
    if (separator === -1) return;
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (key === "out_time_us" || key === "out_time_ms") {
      const microseconds = Number(value);
      if (Number.isFinite(microseconds) && microseconds >= 0) {
        const seconds = microseconds / 1_000_000;
        if (baseline === null) baseline = seconds;
        emitProgress(Math.max(seconds - baseline, 0));
      }
    } else if (key === "progress" && value === "end") {
      options.onProgress?.(1);
    }
  };

  const result = await runProcess(ffmpegPath, fullArgs, {
    signal: options.signal,
    captureStdout: false,
    onStdoutChunk: (chunk) => {
      pending += chunk.toString("utf8");
      let newlineIndex = pending.indexOf("\n");
      while (newlineIndex !== -1) {
        const line = pending.slice(0, newlineIndex).trim();
        pending = pending.slice(newlineIndex + 1);
        if (line) handleLine(line);
        newlineIndex = pending.indexOf("\n");
      }
    },
    missingCode: "ffmpegMissing",
  });

  if (result.code !== 0) {
    throw new AppError("ffmpegFailed", result.stderr);
  }
  options.onProgress?.(1);
  return { stderr: result.stderr };
}
