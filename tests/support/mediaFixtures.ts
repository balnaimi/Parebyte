import { spawn } from "node:child_process";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export const projectRoot = process.cwd();
export const ffmpegPath = path.join(projectRoot, "node_modules", "ffmpeg-static", "ffmpeg");
export const ffprobePath = path.join(projectRoot, "vendor", "bin", "ffprobe");
export const FIXTURE_MARKER = ".parebyte-fixtures-v3";

export interface Fixtures {
  dir: string;
  video: string;
  videoMkv: string;
  videoWebm: string;
  videoAvi: string;
  longVideo: string;
  audioWav: string;
  audioMp3: string;
  audioM4a: string;
  audioFlac: string;
  audioOgg: string;
  audioOpus: string;
}

export interface SpawnResult {
  stdout: Buffer;
  stderr: string;
  code: number;
}

export function run(command: string, args: readonly string[]): Promise<SpawnResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], { stdio: ["ignore", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ stdout: Buffer.concat(stdout), stderr, code: code ?? -1 }));
  });
}

async function runFfmpeg(args: readonly string[]): Promise<void> {
  const result = await run(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
  if (result.code !== 0) {
    throw new Error(`ffmpeg failed (${result.code}): ${result.stderr}`);
  }
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function fixturePaths(dir: string): Fixtures {
  return {
    dir,
    video: path.join(dir, "video.mp4"),
    videoMkv: path.join(dir, "video.mkv"),
    videoWebm: path.join(dir, "video.webm"),
    videoAvi: path.join(dir, "video.avi"),
    longVideo: path.join(dir, "long-video.mp4"),
    audioWav: path.join(dir, "audio.wav"),
    audioMp3: path.join(dir, "audio.mp3"),
    audioM4a: path.join(dir, "audio.m4a"),
    audioFlac: path.join(dir, "audio.flac"),
    audioOgg: path.join(dir, "audio.ogg"),
    audioOpus: path.join(dir, "audio.opus"),
  };
}

/**
 * Generates an 8 second cue sheet: four 2 second colors and tones
 * (red/440, lime/880, blue/1320, yellow/1760). Keyframes land on 2 second marks.
 * It also generates a 15 minute low-frame-rate video for deep zoom testing.
 */
export async function ensureFixtures(dir: string): Promise<Fixtures> {
  const fixtures = fixturePaths(dir);
  const marker = path.join(dir, FIXTURE_MARKER);
  if (await exists(marker)) return fixtures;

  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });

  const colors = ["red", "lime", "blue", "yellow"];
  const tones = [440, 880, 1320, 1760];
  const videoInputs = colors.flatMap((color) => ["-f", "lavfi", "-i", `color=c=${color}:s=320x180:r=30:d=2`]);
  const audioInputs = tones.flatMap((tone) => [
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=${tone}:sample_rate=48000:duration=2`,
  ]);

  await runFfmpeg([
    ...videoInputs,
    ...audioInputs,
    "-filter_complex",
    "[0:v][1:v][2:v][3:v]concat=n=4:v=1:a=0,format=yuv420p[v];[4:a][5:a][6:a][7:a]concat=n=4:v=0:a=1[a]",
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-g",
    "60",
    "-keyint_min",
    "60",
    "-sc_threshold",
    "0",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    fixtures.video,
  ]);

  await runFfmpeg([
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=48000:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=880:sample_rate=48000:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=1320:sample_rate=48000:duration=2",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=1760:sample_rate=48000:duration=2",
    "-filter_complex",
    "[0:a][1:a][2:a][3:a]concat=n=4:v=0:a=1[a]",
    "-map",
    "[a]",
    "-c:a",
    "pcm_s16le",
    fixtures.audioWav,
  ]);

  await runFfmpeg(["-i", fixtures.video, "-c", "copy", fixtures.videoMkv]);
  await runFfmpeg(["-i", fixtures.video, "-c:v", "mpeg4", "-q:v", "6", "-g", "60", "-c:a", "libmp3lame", "-b:a", "128k", fixtures.videoAvi]);
  await runFfmpeg([
    "-f",
    "lavfi",
    "-i",
    "color=c=black:s=64x64:r=1:d=900",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=8000:duration=900",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "stillimage",
    "-pix_fmt",
    "yuv420p",
    "-g",
    "60",
    "-keyint_min",
    "60",
    "-c:a",
    "aac",
    "-b:a",
    "16k",
    "-movflags",
    "+faststart",
    "-shortest",
    fixtures.longVideo,
  ]);
  await runFfmpeg([
    "-i",
    fixtures.video,
    "-c:v",
    "libvpx-vp9",
    "-deadline",
    "realtime",
    "-cpu-used",
    "8",
    "-b:v",
    "0",
    "-crf",
    "38",
    "-g",
    "60",
    "-keyint_min",
    "60",
    "-row-mt",
    "1",
    "-c:a",
    "libopus",
    "-b:a",
    "96k",
    fixtures.videoWebm,
  ]);

  await runFfmpeg(["-i", fixtures.audioWav, "-c:a", "libmp3lame", "-b:a", "192k", fixtures.audioMp3]);
  await runFfmpeg(["-i", fixtures.audioWav, "-c:a", "aac", "-b:a", "192k", fixtures.audioM4a]);
  await runFfmpeg(["-i", fixtures.audioWav, "-c:a", "flac", fixtures.audioFlac]);
  await runFfmpeg(["-i", fixtures.audioWav, "-c:a", "libvorbis", "-q:a", "6", fixtures.audioOgg]);
  await runFfmpeg(["-i", fixtures.audioWav, "-c:a", "libopus", "-b:a", "160k", fixtures.audioOpus]);

  await writeFile(marker, "ready\n", "utf8");
  return fixtures;
}

export async function decodeAudioSamples(file: string): Promise<Int16Array> {
  const result = await run(ffmpegPath, [
    "-v",
    "error",
    "-i",
    file,
    "-vn",
    "-map",
    "0:a:0",
    "-ac",
    "1",
    "-ar",
    "48000",
    "-f",
    "s16le",
    "-",
  ]);
  if (result.code !== 0) throw new Error(`Could not decode audio from ${file}: ${result.stderr}`);
  const buffer = result.stdout;
  const samples = new Int16Array(Math.floor(buffer.length / 2));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = buffer.readInt16LE(index * 2);
  }
  return samples;
}

export function estimateTone(samples: Int16Array, atSeconds: number, windowSeconds = 0.12): number {
  const sampleRate = 48000;
  const start = Math.max(0, Math.round(atSeconds * sampleRate));
  const end = Math.min(samples.length, start + Math.round(windowSeconds * sampleRate));
  let previous = 0;
  let crossings = 0;
  for (let index = start; index < end; index += 1) {
    const value = samples[index];
    if (Math.abs(value) < 500) continue;
    const sign = value > 0 ? 1 : -1;
    if (previous !== 0 && sign !== previous) crossings += 1;
    previous = sign;
  }
  return crossings / 2 / windowSeconds;
}

export type SimpleColor = "red" | "lime" | "blue" | "yellow" | "other";

export function classifyColor(rgb: [number, number, number]): SimpleColor {
  const [r, g, b] = rgb;
  if (r > 150 && g < 120 && b < 120) return "red";
  if (g > 150 && r < 150 && b < 120) return "lime";
  if (b > 150 && r < 120 && g < 150) return "blue";
  if (r > 150 && g > 150 && b < 120) return "yellow";
  return "other";
}

/** Decodes sequentially (no seeking) and classifies frames at the requested rate. */
export async function decodeFrameColors(file: string, fps = 10): Promise<SimpleColor[]> {
  const result = await run(ffmpegPath, [
    "-v",
    "error",
    "-i",
    file,
    "-an",
    "-vf",
    `fps=${fps},scale=4:4`,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-",
  ]);
  if (result.code !== 0) throw new Error(`Could not decode video from ${file}: ${result.stderr}`);
  const data = result.stdout;
  const frameSize = 4 * 4 * 3;
  const colors: SimpleColor[] = [];
  for (let offset = 0; offset + frameSize <= data.length; offset += frameSize) {
    const frame = data.subarray(offset, offset + frameSize);
    let r = 0;
    let g = 0;
    let b = 0;
    for (let index = 0; index < frame.length; index += 3) {
      r += frame[index];
      g += frame[index + 1];
      b += frame[index + 2];
    }
    const pixels = frame.length / 3;
    colors.push(classifyColor([Math.round(r / pixels), Math.round(g / pixels), Math.round(b / pixels)]));
  }
  return colors;
}

export function colorAtTime(colors: readonly SimpleColor[], seconds: number, fps = 10): SimpleColor {
  if (colors.length === 0) return "other";
  const index = Math.min(colors.length - 1, Math.max(0, Math.round(seconds * fps)));
  return colors[index];
}

export async function probeJson(file: string): Promise<Record<string, unknown>> {
  const result = await run(ffprobePath, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  if (result.code !== 0) throw new Error(`ffprobe failed for ${file}: ${result.stderr}`);
  return JSON.parse(result.stdout.toString("utf8")) as Record<string, unknown>;
}

export async function probeDuration(file: string): Promise<number> {
  const result = await run(ffprobePath, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  if (result.code !== 0) throw new Error(`ffprobe failed for ${file}: ${result.stderr}`);
  return Number.parseFloat(result.stdout.toString("utf8").trim());
}

export async function readSettings(file: string): Promise<{ locale?: string; theme?: string }> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as { locale?: string; theme?: string };
  } catch {
    return {};
  }
}
