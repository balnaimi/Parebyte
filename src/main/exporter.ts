import { randomUUID } from "node:crypto";
import { constants as fsConstants, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  ClipSegment,
  ExportPlan,
  ExportRequest,
  ExportResult,
  ExportedFile,
  PlannedOutput,
  RemovalSegment,
} from "../shared/types";
import {
  baseNameOf,
  fileNameKey,
  normaliseStem,
  pickUniqueFileName,
} from "../shared/naming";
import {
  MIN_SEGMENT_DURATION,
  RANGE_EPSILON,
  computeKeptParts,
  mergeRanges,
  type TimeRange,
} from "../shared/segments";
import { AppError, toErrorPayload } from "./errors";
import { runFfmpegWithProgress } from "./process";
import { checkMediaReadable, type EngineConfig } from "./probe";
import { MATROSKA_SEEK_COMPENSATION, type MediaSession } from "./session";

const DIRECT_CONCAT_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".avi"]);
const FASTSTART_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".m4a", ".m4b"]);

interface BaseJob {
  jobIndex: number;
  label: string;
  fileName: string;
  outputPath: string;
  duration: number;
  flacReencoded: boolean;
  renamedForConflict: boolean;
}

export interface ClipJob extends BaseJob {
  kind: "clip";
  clipId: string;
  start: number;
  end: number;
  copyWholeFile: boolean;
}

export interface RemoveJob extends BaseJob {
  kind: "remove";
  keptParts: TimeRange[];
}

export type ExportJob = ClipJob | RemoveJob;

export interface PreparedExport {
  plan: ExportPlan;
  jobs: ExportJob[];
}

export type ExportProgressCallback = (jobIndex: number, jobProgress: number) => void;

function fixed(seconds: number): string {
  return seconds.toFixed(6);
}

function withMovFlags(args: string[], extension: string): void {
  if (FASTSTART_EXTENSIONS.has(extension)) {
    args.push("-movflags", "+faststart");
  }
}

function audioVideoMaps(session: MediaSession): string[] {
  const maps: string[] = ["-map", "0:v:0"];
  if (session.info.hasAudio) maps.push("-map", "0:a:0");
  return maps;
}

/**
 * Builds a video stream-copy range command.
 * finalMode adds output container flags and source metadata when a work copy was used.
 */
export function buildVideoRangeArgs(
  session: MediaSession,
  range: TimeRange,
  outputPath: string,
  finalMode: boolean,
): string[] {
  const args: string[] = [];
  if (range.start > RANGE_EPSILON) {
    if (session.requiresMatroskaSeekCompensation) {
      args.push(
        "-ss",
        fixed(range.start + MATROSKA_SEEK_COMPENSATION),
        "-itsoffset",
        fixed(MATROSKA_SEEK_COMPENSATION),
      );
    } else {
      args.push("-ss", fixed(range.start));
    }
  }
  args.push("-i", session.effectivePath);
  if (finalMode && session.workApplied) {
    args.push("-i", session.sourcePath);
  }
  args.push("-t", fixed(range.end - range.start), ...audioVideoMaps(session), "-c", "copy");
  args.push("-map_chapters", "-1");
  if (finalMode) {
    args.push("-map_metadata", session.workApplied ? "1" : "0");
    withMovFlags(args, path.extname(outputPath).toLowerCase());
  } else {
    args.push("-map_metadata", "-1");
  }
  args.push(outputPath);
  return args;
}

export function buildAudioRangeArgs(
  session: MediaSession,
  range: TimeRange,
  outputPath: string,
  finalMode: boolean,
): string[] {
  const args = [
    "-i",
    session.sourcePath,
    "-ss",
    fixed(range.start),
    "-t",
    fixed(range.end - range.start),
    "-map",
    "0:a:0",
    "-c",
    "copy",
    "-copyinkf",
    "-map_chapters",
    "-1",
  ];
  if (finalMode) {
    args.push("-map_metadata", "0");
    withMovFlags(args, path.extname(outputPath).toLowerCase());
  } else {
    args.push("-map_metadata", "-1");
  }
  args.push(outputPath);
  return args;
}

export function buildFlacEncodeArgs(
  session: MediaSession,
  range: TimeRange,
  outputPath: string,
): string[] {
  const args: string[] = [];
  if (range.start > RANGE_EPSILON) {
    args.push("-ss", fixed(range.start));
  }
  args.push(
    "-i",
    session.sourcePath,
    "-t",
    fixed(range.end - range.start),
    "-vn",
    "-map",
    "0:a:0",
    "-c:a",
    "flac",
    "-compression_level",
    "5",
    "-map_metadata",
    "0",
    "-map_chapters",
    "-1",
    outputPath,
  );
  return args;
}

export function buildFlacConcatFilter(keptParts: readonly TimeRange[]): string {
  const labels = keptParts.map((_, index) => `a${index}`);
  const parts = keptParts.map(
    (part, index) =>
      `[0:a:0]atrim=start=${fixed(part.start)}:end=${fixed(part.end)},asetpts=PTS-STARTPTS[${labels[index]}]`,
  );
  return `${parts.join(";")};${labels.map((label) => `[${label}]`).join("")}concat=n=${keptParts.length}:v=0:a=1[aout]`;
}

function concatQuote(filePath: string): string {
  const absolute = path.resolve(filePath);
  return `file '${absolute.replace(/'/g, "'\\''")}'`;
}

export function writeConcatList(parts: readonly string[]): string {
  return ["ffconcat version 1.0", ...parts.map(concatQuote)].join("\n") + "\n";
}

function clampRangeToDuration(range: TimeRange, duration: number): TimeRange {
  const start = Math.min(Math.max(range.start, 0), duration);
  const end = Math.min(Math.max(range.end, 0), duration);
  return { start, end };
}

function validateClip(clip: ClipSegment, duration: number, index: number): ClipSegment {
  if (
    !clip ||
    typeof clip.start !== "number" ||
    typeof clip.end !== "number" ||
    !Number.isFinite(clip.start) ||
    !Number.isFinite(clip.end)
  ) {
    throw new AppError("invalidRequest", `Invalid clip at index ${index}`);
  }
  const range = clampRangeToDuration({ start: clip.start, end: clip.end }, duration);
  if (range.end - range.start < MIN_SEGMENT_DURATION - RANGE_EPSILON) {
    throw new AppError("invalidRequest", `Clip ${index + 1} is too short`);
  }
  return {
    id: typeof clip.id === "string" && clip.id ? clip.id : `clip-${index + 1}`,
    name: typeof clip.name === "string" ? clip.name : "",
    start: range.start,
    end: range.end,
  };
}

function validateRemoval(removal: RemovalSegment, duration: number, index: number): RemovalSegment {
  if (
    !removal ||
    typeof removal.start !== "number" ||
    typeof removal.end !== "number" ||
    !Number.isFinite(removal.start) ||
    !Number.isFinite(removal.end)
  ) {
    throw new AppError("invalidRequest", `Invalid removal at index ${index}`);
  }
  const range = clampRangeToDuration({ start: removal.start, end: removal.end }, duration);
  return {
    id: typeof removal.id === "string" && removal.id ? removal.id : `remove-${index + 1}`,
    start: range.start,
    end: range.end,
  };
}

interface NamedJob {
  kind: "clip" | "remove";
  clipId?: string;
  start?: number;
  end?: number;
  keptParts?: TimeRange[];
  stem: string;
  fallbackStem: string;
  label: string;
  duration: number;
  copyWholeFile: boolean;
  flacReencoded: boolean;
}

/**
 * Produces a deterministic export plan and the internal job descriptions.
 * Output names are made unique even when overwrite is enabled.
 */
export async function prepareExport(
  session: MediaSession,
  request: ExportRequest,
): Promise<PreparedExport> {
  if (!request || !Array.isArray(request.clips) || !Array.isArray(request.removals)) {
    throw new AppError("invalidRequest");
  }
  const duration = session.info.duration;
  const targetExtension = session.targetExtension.toLowerCase();

  const sourceStats = await fs.stat(session.sourcePath).catch(() => null);
  if (!sourceStats || !sourceStats.isFile()) throw new AppError("fileNotFound", session.sourcePath);

  const clips = request.clips
    .map((clip, index) => validateClip(clip, duration, index))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const removals = request.removals
    .map((removal, index) => validateRemoval(removal, duration, index))
    .filter((removal) => removal.end - removal.start > RANGE_EPSILON);
  const mergedRemovals = mergeRanges(removals, true);

  if (clips.length === 0 && mergedRemovals.length === 0) throw new AppError("exportEmpty");

  const keptParts = mergedRemovals.length > 0 ? computeKeptParts(duration, mergedRemovals) : [];
  if (mergedRemovals.length > 0 && keptParts.length === 0) {
    throw new AppError("noRemainingContent");
  }

  const outputDir = path.resolve(typeof request.outputDir === "string" ? request.outputDir : "");
  if (!request.outputDir) throw new AppError("exportFolder");
  try {
    const dirStats = await fs.stat(outputDir);
    if (!dirStats.isDirectory()) throw new Error("not a directory");
    await fs.access(outputDir, fsConstants.W_OK);
  } catch {
    throw new AppError("exportFolder", outputDir);
  }

  let entries;
  try {
    entries = await fs.readdir(outputDir, { withFileTypes: true });
  } catch (error) {
    throw new AppError("exportFolder", error instanceof Error ? error.message : String(error));
  }
  const existingNames = new Set<string>();
  const directoryNames = new Set<string>();
  for (const entry of entries) {
    const key = fileNameKey(entry.name);
    existingNames.add(key);
    if (entry.isDirectory()) directoryNames.add(key);
  }

  const overwrite = Boolean(request.overwrite);
  const sourceDir = path.dirname(session.sourcePath);
  const sameDirectory = path.resolve(sourceDir) === outputDir;
  const usedKeys = new Set<string>();
  if (sameDirectory) usedKeys.add(fileNameKey(session.info.fileName));

  const removeStemFallback = `${baseNameOf(session.info.fileName)}-edited`;
  const namedJobs: NamedJob[] = clips.map((clip, index) => {
    const clipNumber = String(index + 1).padStart(2, "0");
    const fallback = `clip-${clipNumber}`;
    const copyWholeFile = clip.start <= RANGE_EPSILON && clip.end >= duration - 0.001;
    const stem = normaliseStem(clip.name, targetExtension, fallback);
    return {
      kind: "clip",
      clipId: clip.id,
      start: clip.start,
      end: clip.end,
      stem,
      fallbackStem: fallback,
      label: clip.name.trim() || stem,
      duration: clip.end - clip.start,
      copyWholeFile,
      flacReencoded: session.isFlacAudio && !copyWholeFile,
    };
  });
  if (mergedRemovals.length > 0) {
    const stem = normaliseStem(request.removalName, targetExtension, removeStemFallback);
    namedJobs.push({
      kind: "remove",
      keptParts,
      stem,
      fallbackStem: removeStemFallback,
      label: stem,
      duration: keptParts.reduce((sum, part) => sum + (part.end - part.start), 0),
      copyWholeFile: false,
      flacReencoded: session.isFlacAudio,
    });
  }

  const jobs: ExportJob[] = [];
  const outputs: PlannedOutput[] = [];

  for (let index = 0; index < namedJobs.length; index += 1) {
    const named = namedJobs[index];
    const baseName = `${named.stem}${targetExtension}`;
    const isTaken = (candidate: string): boolean => {
      const key = fileNameKey(candidate);
      if (usedKeys.has(key)) return true;
      if (sameDirectory && key === fileNameKey(session.info.fileName)) return true;
      if (directoryNames.has(key)) return true;
      if (!overwrite && existingNames.has(key)) return true;
      return false;
    };
    const fileName = pickUniqueFileName(named.stem, targetExtension, isTaken);
    usedKeys.add(fileNameKey(fileName));
    const outputPath = path.join(outputDir, fileName);
    const renamedForConflict = fileName !== baseName;
    const base: BaseJob = {
      jobIndex: index,
      label: named.label,
      fileName,
      outputPath,
      duration: named.duration,
      flacReencoded: named.flacReencoded,
      renamedForConflict,
    };

    let job: ExportJob;
    if (named.kind === "clip") {
      job = {
        ...base,
        kind: "clip",
        clipId: named.clipId ?? `clip-${index + 1}`,
        start: named.start ?? 0,
        end: named.end ?? 0,
        copyWholeFile: named.copyWholeFile,
      };
    } else {
      job = { ...base, kind: "remove", keptParts: named.keptParts ?? [] };
    }
    jobs.push(job);
    outputs.push({
      jobIndex: job.jobIndex,
      kind: job.kind,
      label: job.label,
      fileName: job.fileName,
      outputPath: job.outputPath,
      duration: job.duration,
      renamedForConflict: job.renamedForConflict,
      flacReencoded: job.flacReencoded,
    });
  }

  const plan: ExportPlan = {
    outputs,
    outputDir,
    sourcePath: session.sourcePath,
    sourceName: session.info.fileName,
    overwrite,
    flacReencoded: jobs.some((job) => job.flacReencoded),
  };
  return { plan, jobs };
}

interface JobContext {
  config: EngineConfig;
  session: MediaSession;
  tempDir: string;
  signal?: AbortSignal;
  onProgress: (progress: number) => void;
}

function stageProgress(
  onProgress: (progress: number) => void,
  start: number,
  end: number,
): (progress: number) => void {
  return (progress) => onProgress(start + (end - start) * Math.min(Math.max(progress, 0), 1));
}

async function cutVideoToFile(
  context: JobContext,
  range: TimeRange,
  outputPath: string,
  finalMode: boolean,
  startProgress: number,
  endProgress: number,
): Promise<void> {
  const args = buildVideoRangeArgs(context.session, range, outputPath, finalMode);
  await runFfmpegWithProgress(context.config.ffmpegPath, args, {
    signal: context.signal,
    durationSec: range.end - range.start,
    onProgress: stageProgress(context.onProgress, startProgress, endProgress),
  });
}

async function cutAudioToFile(
  context: JobContext,
  range: TimeRange,
  outputPath: string,
  finalMode: boolean,
  startProgress: number,
  endProgress: number,
): Promise<void> {
  const args = buildAudioRangeArgs(context.session, range, outputPath, finalMode);
  await runFfmpegWithProgress(context.config.ffmpegPath, args, {
    signal: context.signal,
    durationSec: range.end - range.start,
    onProgress: stageProgress(context.onProgress, startProgress, endProgress),
  });
}

async function encodeFlacClip(
  context: JobContext,
  range: TimeRange,
  outputPath: string,
  startProgress: number,
  endProgress: number,
): Promise<void> {
  const args = buildFlacEncodeArgs(context.session, range, outputPath);
  await runFfmpegWithProgress(context.config.ffmpegPath, args, {
    signal: context.signal,
    durationSec: range.end - range.start,
    onProgress: stageProgress(context.onProgress, startProgress, endProgress),
  });
}

async function encodeFlacConcat(
  context: JobContext,
  keptParts: readonly TimeRange[],
  outputPath: string,
  totalDuration: number,
): Promise<void> {
  const args = [
    "-i",
    context.session.sourcePath,
    "-filter_complex",
    buildFlacConcatFilter(keptParts),
    "-map",
    "[aout]",
    "-vn",
    "-c:a",
    "flac",
    "-compression_level",
    "5",
    "-map_metadata",
    "0",
    "-map_chapters",
    "-1",
    outputPath,
  ];
  await runFfmpegWithProgress(context.config.ffmpegPath, args, {
    signal: context.signal,
    durationSec: totalDuration,
    onProgress: context.onProgress,
  });
}

async function concatAudioDirect(
  context: JobContext,
  partPaths: readonly string[],
  outputPath: string,
  totalDuration: number,
  startProgress: number,
  endProgress: number,
): Promise<void> {
  const listPath = path.join(context.tempDir, "audio-concat.txt");
  await fs.writeFile(listPath, writeConcatList(partPaths), "utf8");
  const args = [
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listPath,
    "-i",
    context.session.sourcePath,
    "-map",
    "0:a:0",
    "-c",
    "copy",
    "-map_metadata",
    "1",
    "-map_chapters",
    "-1",
  ];
  withMovFlags(args, path.extname(outputPath).toLowerCase());
  args.push(outputPath);
  await runFfmpegWithProgress(context.config.ffmpegPath, args, {
    signal: context.signal,
    durationSec: totalDuration,
    onProgress: stageProgress(context.onProgress, startProgress, endProgress),
  });
}

async function concatVideo(
  context: JobContext,
  partPaths: readonly string[],
  outputPath: string,
  totalDuration: number,
  direct: boolean,
  startProgress: number,
  endProgress: number,
): Promise<void> {
  const listPath = path.join(context.tempDir, "video-concat.txt");
  await fs.writeFile(listPath, writeConcatList(partPaths), "utf8");

  if (direct) {
    const args = [
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listPath,
      "-i",
      context.session.sourcePath,
      ...audioVideoMaps(context.session),
      "-c",
      "copy",
      "-map_metadata",
      "1",
      "-map_chapters",
      "-1",
    ];
    withMovFlags(args, path.extname(outputPath).toLowerCase());
    args.push(outputPath);
    await runFfmpegWithProgress(context.config.ffmpegPath, args, {
      signal: context.signal,
      durationSec: totalDuration,
      onProgress: stageProgress(context.onProgress, startProgress, endProgress),
    });
    return;
  }

  const joinedPath = path.join(context.tempDir, "joined.mkv");
  const concatArgs = [
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listPath,
    ...audioVideoMaps(context.session),
    "-c",
    "copy",
    "-map_metadata",
    "-1",
    "-map_chapters",
    "-1",
    joinedPath,
  ];
  const midProgress = startProgress + (endProgress - startProgress) * 0.45;
  await runFfmpegWithProgress(context.config.ffmpegPath, concatArgs, {
    signal: context.signal,
    durationSec: totalDuration,
    onProgress: stageProgress(context.onProgress, startProgress, midProgress),
  });

  const remuxArgs = [
    "-i",
    joinedPath,
    "-i",
    context.session.sourcePath,
    ...audioVideoMaps(context.session),
    "-c",
    "copy",
    "-map_metadata",
    "1",
    "-map_chapters",
    "-1",
  ];
  withMovFlags(remuxArgs, path.extname(outputPath).toLowerCase());
  remuxArgs.push(outputPath);
  await runFfmpegWithProgress(context.config.ffmpegPath, remuxArgs, {
    signal: context.signal,
    durationSec: totalDuration,
    onProgress: stageProgress(context.onProgress, midProgress, endProgress),
  });
}

async function cutParts(
  context: JobContext,
  parts: readonly TimeRange[],
  extension: string,
  video: boolean,
  startProgress: number,
  endProgress: number,
): Promise<string[]> {
  const partPaths: string[] = [];
  const totalDuration = parts.reduce((sum, part) => sum + (part.end - part.start), 0);
  let completed = 0;
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const partPath = path.join(
      context.tempDir,
      `part-${String(index).padStart(4, "0")}${extension}`,
    );
    const partStart = startProgress + (endProgress - startProgress) * (completed / totalDuration);
    const partEnd =
      startProgress + (endProgress - startProgress) * ((completed + part.end - part.start) / totalDuration);
    if (video) {
      await cutVideoToFile(context, part, partPath, false, partStart, partEnd);
    } else {
      await cutAudioToFile(context, part, partPath, false, partStart, partEnd);
    }
    context.onProgress(partEnd);
    completed += part.end - part.start;
    partPaths.push(partPath);
  }
  return partPaths;
}

async function verifyAndCommitWithConfig(
  config: EngineConfig,
  tempPath: string,
  outputPath: string,
): Promise<number> {
  const readable = await checkMediaReadable(config, tempPath);
  if (!readable) {
    throw new AppError("exportFailed", `Output validation failed for ${path.basename(outputPath)}`);
  }
  await fs.rename(tempPath, outputPath);
  const stats = await fs.stat(outputPath);
  return stats.size;
}

async function copyWholeFile(
  context: JobContext,
  tempOutputPath: string,
): Promise<void> {
  if (context.signal?.aborted) throw new AppError("canceled");
  await fs.copyFile(context.session.sourcePath, tempOutputPath, fsConstants.COPYFILE_FICLONE);
  context.onProgress(1);
}

async function runClipJob(
  context: JobContext,
  job: ClipJob,
  tempOutputPath: string,
): Promise<void> {
  if (job.copyWholeFile) {
    await copyWholeFile(context, tempOutputPath);
    return;
  }
  if (context.session.isFlacAudio) {
    await encodeFlacClip(context, { start: job.start, end: job.end }, tempOutputPath, 0, 1);
    return;
  }
  if (!context.session.info.hasVideo) {
    await cutAudioToFile(context, { start: job.start, end: job.end }, tempOutputPath, true, 0, 1);
    return;
  }
  await cutVideoToFile(context, { start: job.start, end: job.end }, tempOutputPath, true, 0, 1);
}

async function runRemoveJob(
  context: JobContext,
  job: RemoveJob,
  tempOutputPath: string,
): Promise<void> {
  const keptParts = job.keptParts;
  if (keptParts.length === 0) throw new AppError("noRemainingContent");
  const totalDuration = keptParts.reduce((sum, part) => sum + (part.end - part.start), 0);

  const session = context.session;
  if (session.isFlacAudio) {
    if (keptParts.length === 1) {
      await encodeFlacClip(context, keptParts[0], tempOutputPath, 0, 1);
    } else {
      await encodeFlacConcat(context, keptParts, tempOutputPath, totalDuration);
    }
    return;
  }

  if (!session.info.hasVideo) {
    if (keptParts.length === 1) {
      await cutAudioToFile(context, keptParts[0], tempOutputPath, true, 0, 1);
      return;
    }
    const partPaths = await cutParts(context, keptParts, session.targetExtension, false, 0, 0.82);
    await concatAudioDirect(context, partPaths, tempOutputPath, totalDuration, 0.82, 1);
    return;
  }

  if (keptParts.length === 1) {
    await cutVideoToFile(context, keptParts[0], tempOutputPath, true, 0, 1);
    return;
  }

  const direct =
    !session.workApplied &&
    session.effectiveExtension === session.targetExtension &&
    DIRECT_CONCAT_EXTENSIONS.has(session.targetExtension);
  const partPaths = await cutParts(
    context,
    keptParts,
    session.effectiveExtension,
    true,
    0,
    0.8,
  );
  await concatVideo(context, partPaths, tempOutputPath, totalDuration, direct, 0.8, 1);
}

async function exportOneJob(
  context: JobContext,
  job: ExportJob,
  targetExtension: string,
): Promise<ExportedFile> {
  const outputDir = path.dirname(job.outputPath);
  const tempOutputPath = path.join(outputDir, `.parebyte-${randomUUID()}${targetExtension}`);
  try {
    if (context.signal?.aborted) throw new AppError("canceled");
    if (job.kind === "clip") {
      await runClipJob(context, job, tempOutputPath);
    } else {
      await runRemoveJob(context, job, tempOutputPath);
    }
    if (context.signal?.aborted) throw new AppError("canceled");
    context.onProgress(1);
    let size: number;
    try {
      size = await verifyAndCommitWithConfig(context.config, tempOutputPath, job.outputPath);
    } catch (error) {
      if (error instanceof AppError && error.code === "exportFailed") throw error;
      throw new AppError(
        "exportFailed",
        error instanceof Error ? error.message : String(error),
      );
    }
    return {
      jobIndex: job.jobIndex,
      kind: job.kind,
      label: job.label,
      fileName: job.fileName,
      outputPath: job.outputPath,
      duration: job.duration,
      renamedForConflict: job.renamedForConflict,
      flacReencoded: job.flacReencoded,
      size,
    };
  } catch (error) {
    await fs.rm(tempOutputPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export interface RunExportOptions {
  config: EngineConfig;
  session: MediaSession;
  prepared: PreparedExport;
  signal?: AbortSignal;
  onProgress?: ExportProgressCallback;
}

export async function runExport(options: RunExportOptions): Promise<ExportResult> {
  const { config, session, prepared, signal, onProgress } = options;
  const completed: ExportedFile[] = [];
  const tempRoot = config.tempRoot || os.tmpdir();
  const { plan, jobs } = prepared;

  try {
    await fs.mkdir(tempRoot, { recursive: true });
    for (const job of jobs) {
      if (signal?.aborted) throw new AppError("canceled");
      const tempDir = await fs.mkdtemp(path.join(tempRoot, "parebyte-export-"));
      try {
        const output = await exportOneJob(
          {
            config,
            session,
            tempDir,
            signal,
            onProgress: (progress) => {
              onProgress?.(job.jobIndex, Math.min(Math.max(progress, 0), 1));
            },
          },
          job,
          session.targetExtension,
        );
        completed.push(output);
        onProgress?.(job.jobIndex, 1);
      } finally {
        await fs.rm(tempDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
    return { success: true, outputs: completed, plan };
  } catch (error) {
    let payload = toErrorPayload(error);
    if (signal?.aborted || payload.code === "canceled") {
      payload = { code: "canceled", message: "canceled" };
      return { success: false, canceled: true, outputs: completed, plan, error: payload };
    }
    if (payload.code === "ffmpegFailed") {
      payload = { code: "exportFailed", message: payload.message, detail: payload.detail };
    }
    return { success: false, canceled: false, outputs: completed, plan, error: payload };
  }
}
