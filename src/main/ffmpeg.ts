import { promises as fs } from "node:fs";
import path from "node:path";
import { AppError } from "./errors";
import { runFfmpegSimple, runFfmpegWithProgress, runProcess } from "./process";
import type { EngineConfig } from "./probe";
import type { WaveformData } from "../shared/types";

export async function getFfmpegVersion(ffmpegPath: string): Promise<string> {
  try {
    const result = await runProcess(ffmpegPath, ["-hide_banner", "-version"], {
      maxStdoutBytes: 1024 * 1024,
      missingCode: "ffmpegMissing",
    });
    if (result.code !== 0) return "";
    const firstLine = result.stdout.toString("utf8").split(/\r?\n/)[0] ?? "";
    const match = firstLine.match(/ffmpeg version\s+(\S+)/i);
    return match?.[1] ?? firstLine.trim();
  } catch {
    return "";
  }
}

export async function extractWaveform(
  config: EngineConfig,
  sourcePath: string,
  duration: number,
  signal?: AbortSignal,
): Promise<WaveformData> {
  const targetPeakCount = Math.max(1, Math.min(600_000, Math.round(duration * 1000)));
  const waveformSampleRate = 16_000;
  const expectedSamples = Math.max(1, Math.round(duration * waveformSampleRate));
  const peaksMin = new Float32Array(targetPeakCount);
  const peaksMax = new Float32Array(targetPeakCount);
  let highestPeak = -1;
  let leftover = Buffer.alloc(0);
  let sampleIndex = 0;

  const processSamples = (chunk: Buffer) => {
    let data = chunk;
    if (leftover.length > 0) {
      data = Buffer.concat([leftover, chunk]);
      leftover = Buffer.alloc(0);
    }
    const usableBytes = data.length - (data.length % 2);
    if (usableBytes < data.length) {
      leftover = Buffer.from(data.subarray(usableBytes));
    }
    for (let offset = 0; offset < usableBytes; offset += 2) {
      const sample = data.readInt16LE(offset) / 32768;
      const bin = Math.min(
        targetPeakCount - 1,
        Math.floor((sampleIndex * targetPeakCount) / expectedSamples),
      );
      if (sample < peaksMin[bin]) peaksMin[bin] = sample;
      if (sample > peaksMax[bin]) peaksMax[bin] = sample;
      if (bin > highestPeak) highestPeak = bin;
      sampleIndex += 1;
    }
  };

  try {
    await runFfmpegSimple(
      config.ffmpegPath,
      [
        "-i",
        sourcePath,
        "-vn",
        "-map",
        "0:a:0",
        "-ac",
        "1",
        "-ar",
        String(waveformSampleRate),
        "-f",
        "s16le",
        "-",
      ],
      {
        signal,
        captureStdout: false,
        onStdoutChunk: processSamples,
        maxStdoutBytes: 0,
      },
    );
  } catch (error) {
    if (error instanceof AppError && error.code === "canceled") throw error;
    const detail = error instanceof AppError ? error.detail ?? error.message : String(error);
    throw new AppError("waveformFailed", detail);
  }

  if (sampleIndex === 0) {
    return { peaksMin: new Float32Array(0), peaksMax: new Float32Array(0), peakRate: 0 };
  }
  const count = highestPeak + 1;
  return {
    peaksMin: peaksMin.slice(0, count),
    peaksMax: peaksMax.slice(0, count),
    peakRate: count / (sampleIndex / waveformSampleRate),
  };
}

export interface WorkCopyResult {
  path: string;
  container: "mp4" | "mkv";
}

async function tryWorkCopy(
  config: EngineConfig,
  sourcePath: string,
  outputPath: string,
  format: "mp4" | "mkv",
  hasAudio: boolean,
  signal?: AbortSignal,
): Promise<boolean> {
  const args = [
    "-i",
    sourcePath,
    "-map",
    "0:v:0",
    ...(hasAudio ? ["-map", "0:a:0"] : []),
    "-c",
    "copy",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
    "-f",
    format,
    outputPath,
  ];
  try {
    await runFfmpegSimple(config.ffmpegPath, args, { signal });
    const stats = await fs.stat(outputPath);
    return stats.size > 0;
  } catch (error) {
    if (error instanceof AppError && error.code === "canceled") throw error;
    await fs.rm(outputPath, { force: true }).catch(() => undefined);
    return false;
  }
}

/**
 * Remuxes Matroska/WebM input to a container that FFmpeg can seek reliably while
 * stream-copying. No media is re-encoded here.
 */
export async function createWorkCopy(
  config: EngineConfig,
  sourcePath: string,
  workDir: string,
  hasAudio: boolean,
  signal?: AbortSignal,
): Promise<WorkCopyResult | null> {
  await fs.mkdir(workDir, { recursive: true });
  const mp4Path = path.join(workDir, "normalized.mp4");
  if (await tryWorkCopy(config, sourcePath, mp4Path, "mp4", hasAudio, signal)) {
    return { path: mp4Path, container: "mp4" };
  }
  const mkvPath = path.join(workDir, "normalized.mkv");
  if (await tryWorkCopy(config, sourcePath, mkvPath, "mkv", hasAudio, signal)) {
    return { path: mkvPath, container: "mkv" };
  }
  return null;
}

export interface PreviewProxyOptions {
  kind: "video" | "audio";
  duration: number;
  hasAudio: boolean;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

export async function generatePreviewProxy(
  config: EngineConfig,
  sourcePath: string,
  outputPath: string,
  options: PreviewProxyOptions,
): Promise<void> {
  let args: string[];
  if (options.kind === "video") {
    args = [
      "-i",
      sourcePath,
      "-map",
      "0:v:0",
      ...(options.hasAudio ? ["-map", "0:a:0"] : []),
      "-vf",
      "scale=960:540:force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "28",
      "-pix_fmt",
      "yuv420p",
      ...(options.hasAudio
        ? ["-c:a", "aac", "-b:a", "128k", "-ac", "2"]
        : ["-an"]),
      "-sn",
      "-dn",
      "-map_metadata",
      "-1",
      "-map_chapters",
      "-1",
      "-movflags",
      "+faststart",
      "-f",
      "mp4",
      outputPath,
    ];
  } else {
    args = [
      "-i",
      sourcePath,
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-ac",
      "2",
      "-map_metadata",
      "-1",
      "-movflags",
      "+faststart",
      "-f",
      "mp4",
      outputPath,
    ];
  }

  try {
    await runFfmpegWithProgress(config.ffmpegPath, args, {
      signal: options.signal,
      durationSec: options.duration,
      onProgress: options.onProgress,
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "canceled") throw error;
    const detail = error instanceof AppError ? error.detail ?? error.message : String(error);
    throw new AppError("previewFailed", detail);
  }
}
