import { AppError } from "./errors";
import { runProcess } from "./process";

export interface EngineConfig {
  ffmpegPath: string;
  ffprobePath: string;
  tempRoot?: string;
}

interface RawStream {
  index: number;
  codec_name?: string;
  codec_long_name?: string;
  codec_type?: string;
  profile?: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  sample_rate?: string;
  channels?: number;
  channel_layout?: string;
  bit_rate?: string;
  duration?: string;
  has_b_frames?: number;
  disposition?: { attached_pic?: number; [key: string]: number | undefined };
  tags?: Record<string, string>;
}

interface RawFormat {
  format_name?: string;
  format_long_name?: string;
  duration?: string;
  size?: string;
  bit_rate?: string;
  start_time?: string;
  tags?: Record<string, string>;
}

export interface ProbeData {
  format: RawFormat;
  streams: RawStream[];
}

async function runFfprobe(
  config: EngineConfig,
  args: readonly string[],
  timeoutMs?: number,
): Promise<string> {
  const controller = timeoutMs ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const result = await runProcess(config.ffprobePath, args, {
      signal: controller?.signal,
      maxStdoutBytes: 128 * 1024 * 1024,
      missingCode: "ffprobeMissing",
    });
    if (result.code !== 0) {
      throw new AppError("probeFailed", result.stderr);
    }
    return result.stdout.toString("utf8");
  } catch (error) {
    if (error instanceof AppError && error.code === "canceled" && controller?.signal.aborted) {
      throw new AppError("probeFailed", "ffprobe timed out");
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function probeFile(config: EngineConfig, filePath: string): Promise<ProbeData> {
  const output = await runFfprobe(
    config,
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      filePath,
    ],
    60_000,
  );
  let parsed: { format?: RawFormat; streams?: RawStream[] };
  try {
    parsed = JSON.parse(output) as { format?: RawFormat; streams?: RawStream[] };
  } catch {
    throw new AppError("probeFailed", "ffprobe returned invalid JSON");
  }
  return { format: parsed.format ?? {}, streams: parsed.streams ?? [] };
}

export function parseFps(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const [numeratorText, denominatorText] = value.split("/");
  const numerator = Number(numeratorText);
  const denominator = denominatorText === undefined ? 1 : Number(denominatorText);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return undefined;
  const fps = numerator / denominator;
  return Number.isFinite(fps) && fps > 0 ? fps : undefined;
}

export function parseDurationSeconds(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseClockDuration(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = value.trim().match(/^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (!match) return undefined;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

export function determineDuration(probe: ProbeData): number | undefined {
  const formatDuration = parseDurationSeconds(probe.format.duration);
  if (formatDuration) return formatDuration;
  let longest: number | undefined;
  for (const stream of probe.streams) {
    const duration = parseDurationSeconds(stream.duration);
    if (duration && (!longest || duration > longest)) longest = duration;
  }
  if (longest) return longest;
  return parseClockDuration(probe.format.tags?.DURATION);
}

export function isAttachedPicture(stream: RawStream): boolean {
  return Boolean(stream.disposition?.attached_pic);
}

export function pickPrimaryStreams(probe: ProbeData): { video?: RawStream; audio?: RawStream } {
  const video = probe.streams.find(
    (stream) => stream.codec_type === "video" && !isAttachedPicture(stream),
  );
  const audio = probe.streams.find((stream) => stream.codec_type === "audio");
  return { video, audio };
}

function parseKeyframesFromCsv(output: string): number[] {
  const frames: number[] = [];
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const columns = trimmed.split(",");
    const time = Number.parseFloat(columns[0] ?? "");
    if (!Number.isFinite(time)) continue;
    frames.push(time);
  }
  return frames;
}

function normaliseKeyframes(values: readonly number[], duration: number): number[] {
  const unique: number[] = [];
  const sorted = [...values]
    .filter((value) => Number.isFinite(value) && value >= -0.001 && value <= duration + 0.5)
    .map((value) => Math.max(value, 0))
    .sort((a, b) => a - b);
  for (const value of sorted) {
    const previous = unique[unique.length - 1];
    if (previous === undefined || Math.abs(value - previous) > 0.0005) unique.push(value);
  }
  return unique.map((value) => Number(value.toFixed(6)));
}

/**
 * Reads keyframe timestamps from video packets. Packet flags are more reliable than
 * frame flags for some codecs (notably VP9 in WebM).
 */
export async function readVideoKeyframes(
  config: EngineConfig,
  filePath: string,
  duration: number,
): Promise<number[]> {
  const packetOutput = await runFfprobe(config, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "packet=pts_time,flags",
    "-of",
    "csv=p=0",
    filePath,
  ]);

  const packetFrames: number[] = [];
  for (const line of packetOutput.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const columns = trimmed.split(",");
    if (columns.length < 2 || !columns[1].includes("K")) continue;
    const time = Number.parseFloat(columns[0]);
    if (Number.isFinite(time)) packetFrames.push(time);
  }

  let keyframes = normaliseKeyframes(packetFrames, duration);
  if (keyframes.length === 0) {
    // Fallback for containers that do not expose keyframe packet flags.
    const frameOutput = await runFfprobe(config, [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-skip_frame",
      "nokey",
      "-show_entries",
      "frame=best_effort_timestamp_time",
      "-of",
      "csv=p=0",
      filePath,
    ]);
    keyframes = normaliseKeyframes(parseKeyframesFromCsv(frameOutput), duration);
  }
  return keyframes;
}

export async function checkMediaReadable(config: EngineConfig, filePath: string): Promise<boolean> {
  try {
    const result = await runProcess(
      config.ffprobePath,
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", filePath],
      { missingCode: "ffprobeMissing" },
    );
    return result.code === 0;
  } catch {
    return false;
  }
}
