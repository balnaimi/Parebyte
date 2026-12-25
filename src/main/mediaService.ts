import { createHash, randomBytes, randomUUID } from "node:crypto";
import { constants as fsConstants, promises as fs } from "node:fs";
import path from "node:path";
import { MEDIA_HOST, MEDIA_SCHEME, SUPPORTED_EXTENSIONS } from "../shared/constants";
import type {
  MediaInfo,
  PreparedPreview,
  PreviewProgressEvent,
  StreamSummary,
  WaveformData,
} from "../shared/types";
import { AppError } from "./errors";
import {
  createWorkCopy,
  extractWaveform,
  generatePreviewProxy,
} from "./ffmpeg";
import { isDirectPlayable } from "./playability";
import {
  determineDuration,
  parseDurationSeconds,
  parseFps,
  pickPrimaryStreams,
  probeFile,
  readVideoKeyframes,
  type EngineConfig,
  type ProbeData,
} from "./probe";
import type { MediaSession } from "./session";

export interface MediaServiceOptions {
  workRoot: string;
  previewCacheDir: string;
  onPreviewProgress?: (event: PreviewProgressEvent) => void;
}

function extensionWithDot(extension: string): string {
  return extension.toLowerCase();
}

function videoSummary(stream: ProbeData["streams"][number]): StreamSummary {
  const bitRate = stream.bit_rate ? Number(stream.bit_rate) : undefined;
  return {
    index: stream.index,
    codec: stream.codec_name ?? "unknown",
    codecLongName: stream.codec_long_name,
    profile: stream.profile,
    width: stream.width,
    height: stream.height,
    fps: parseFps(stream.avg_frame_rate) ?? parseFps(stream.r_frame_rate),
    pixelFormat: stream.pix_fmt,
    bitRate: bitRate !== undefined && Number.isFinite(bitRate) ? bitRate : undefined,
    hasBFrames: stream.has_b_frames,
    duration: parseDurationSeconds(stream.duration),
  };
}

function audioSummary(stream: ProbeData["streams"][number]): StreamSummary {
  return {
    index: stream.index,
    codec: stream.codec_name ?? "unknown",
    codecLongName: stream.codec_long_name,
    profile: stream.profile,
    sampleRate: stream.sample_rate ? Number(stream.sample_rate) : undefined,
    channels: stream.channels,
    channelLayout: stream.channel_layout,
    bitRate: stream.bit_rate ? Number(stream.bit_rate) : undefined,
    duration: parseDurationSeconds(stream.duration),
  };
}

function isMatroskaFormat(formatName: string | undefined): boolean {
  if (!formatName) return false;
  return formatName.split(",").some((entry) => entry === "matroska" || entry === "webm");
}

function tokenUrl(token: string): string {
  return `${MEDIA_SCHEME}://${MEDIA_HOST}/${token}`;
}

function isPathInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export class MediaService {
  readonly tokens = new Map<string, string>();
  current: MediaSession | null = null;
  private readonly previewInFlight = new Map<string, Promise<string>>();
  private readonly previewDir: string;
  private readonly workRoot: string;

  constructor(
    private readonly config: EngineConfig,
    private readonly options: MediaServiceOptions,
  ) {
    this.workRoot = options.workRoot;
    this.previewDir = options.previewCacheDir;
  }

  getConfig(): EngineConfig {
    return this.config;
  }

  registerFileToken(filePath: string): string {
    const token = randomBytes(18).toString("base64url");
    this.tokens.set(token, filePath);
    return token;
  }

  tokenUrlFor(filePath: string): string {
    return tokenUrl(this.registerFileToken(filePath));
  }

  resolveToken(token: string): string | undefined {
    return this.tokens.get(token);
  }

  mediaUrl(directToken: string): string {
    return tokenUrl(directToken);
  }

  private assertCurrent(mediaId: string): MediaSession {
    const session = this.current;
    if (!session || session.id !== mediaId) throw new AppError("mediaNotOpen");
    return session;
  }

  async open(filePath: string): Promise<MediaInfo> {
    if (typeof filePath !== "string" || !filePath) throw new AppError("openFailed", "Invalid file path");
    const absolutePath = path.resolve(filePath);
    const extension = extensionWithDot(path.extname(absolutePath));
    const extensionWithoutDot = extension.slice(1);
    if (!SUPPORTED_EXTENSIONS.includes(extensionWithoutDot)) {
      throw new AppError("unsupportedFormat", extension || "(no extension)");
    }

    let stats;
    try {
      stats = await fs.stat(absolutePath);
      await fs.access(absolutePath, fsConstants.R_OK);
    } catch {
      throw new AppError("fileNotFound", absolutePath);
    }
    if (!stats.isFile()) throw new AppError("notAFile", absolutePath);

    let probe: ProbeData;
    try {
      probe = await probeFile(this.config, absolutePath);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("probeFailed", error instanceof Error ? error.message : String(error));
    }

    const { video: rawVideo, audio: rawAudio } = pickPrimaryStreams(probe);
    if (!rawVideo && !rawAudio) throw new AppError("noMediaStreams");
    const duration = determineDuration(probe);
    if (!duration) throw new AppError("noDuration");

    const kind = rawVideo ? "video" : "audio";
    const video = rawVideo ? videoSummary(rawVideo) : undefined;
    const audio = rawAudio ? audioSummary(rawAudio) : undefined;
    const id = randomUUID();
    const sourceName = path.basename(absolutePath);
    const formatName = probe.format.format_name ?? "";

    let workDir: string | undefined;
    let workApplied = false;
    let workContainer: "mp4" | "mkv" | undefined;
    let effectivePath = absolutePath;
    let effectiveExtension = extension;
    let workCopyError: unknown;

    try {
      if (kind === "video" && isMatroskaFormat(formatName)) {
        workDir = path.join(this.workRoot, id);
        await fs.mkdir(workDir, { recursive: true });
        let work;
        try {
          work = await createWorkCopy(this.config, absolutePath, workDir, Boolean(rawAudio));
        } catch (error) {
          workCopyError = error;
          work = null;
        }
        if (work) {
          workApplied = true;
          workContainer = work.container;
          effectivePath = work.path;
          effectiveExtension = extensionWithDot(path.extname(work.path));
        }
      }

      let keyframes: number[] = [];
      if (kind === "video") {
        try {
          keyframes = await readVideoKeyframes(this.config, effectivePath, duration);
        } catch (error) {
          if (error instanceof AppError && error.code === "canceled") throw error;
          throw new AppError(
            "keyframesFailed",
            error instanceof AppError ? error.detail ?? error.message : String(error),
          );
        }
        if (keyframes.length === 0) {
          // A missing keyframe index makes safe lossless video cutting impossible.
          throw new AppError("keyframesFailed", "No video keyframes were detected");
        }
      }

      const requiresMatroskaSeekCompensation =
        kind === "video" &&
        (effectiveExtension === ".mkv" || effectiveExtension === ".webm") &&
        (rawVideo?.has_b_frames ?? 0) > 0;
      const isFlacAudio = kind === "audio" && extension === ".flac";
      const needsProxy = !isDirectPlayable(extension, kind, rawVideo ? {
        codec: rawVideo.codec_name ?? "unknown",
        pixelFormat: rawVideo.pix_fmt,
      } : undefined, rawAudio ? {
        codec: rawAudio.codec_name ?? "unknown",
      } : undefined);

      const directToken = this.registerFileToken(absolutePath);
      const info: MediaInfo = {
        id,
        fileName: sourceName,
        extension,
        directory: path.dirname(absolutePath),
        sourcePath: absolutePath,
        size: stats.size,
        duration,
        kind,
        formatName,
        formatLongName: probe.format.format_long_name ?? formatName,
        bitRate: probe.format.bit_rate ? Number(probe.format.bit_rate) : undefined,
        video,
        audio,
        hasVideo: kind === "video",
        hasAudio: Boolean(rawAudio),
        needsProxy,
        previewUrl: tokenUrl(directToken),
        keyframes,
        workApplied,
        isFlacAudio,
      };

      const oldSession = this.current;
      const session: MediaSession = {
        id,
        sourcePath: absolutePath,
        effectivePath,
        effectiveExtension,
        targetExtension: extension,
        workDir,
        workApplied,
        workContainer,
        requiresMatroskaSeekCompensation,
        isFlacAudio,
        info,
      };
      this.current = session;

      if (oldSession?.workDir && oldSession.workDir !== workDir) {
        const canDelete = isPathInside(this.workRoot, oldSession.workDir);
        if (canDelete) {
          await fs.rm(oldSession.workDir, { recursive: true, force: true }).catch(() => undefined);
        }
      }
      return info;
    } catch (error) {
      if (workDir) {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
      }
      if (error instanceof AppError) throw error;
      const suffix = workCopyError instanceof Error ? ` (${workCopyError.message})` : "";
      throw new AppError("openFailed", `${error instanceof Error ? error.message : String(error)}${suffix}`);
    }
  }

  async extractWaveform(mediaId: string, signal?: AbortSignal): Promise<WaveformData> {
    const session = this.assertCurrent(mediaId);
    if (!session.info.hasAudio) {
      return { peaksMin: new Float32Array(0), peaksMax: new Float32Array(0), peakRate: 0 };
    }
    try {
      return await extractWaveform(this.config, session.sourcePath, session.info.duration, signal);
    } catch (error) {
      if (error instanceof AppError && (error.code === "canceled" || error.code === "waveformFailed")) {
        throw error;
      }
      throw new AppError("waveformFailed", error instanceof Error ? error.message : String(error));
    }
  }

  private previewCachePaths(session: MediaSession, stats: { size: number; mtimeMs: number }) {
    const hash = createHash("sha256")
      .update(`${session.sourcePath}|${stats.size}|${stats.mtimeMs}|${session.info.kind}`)
      .digest("hex");
    const extension = session.info.kind === "video" ? ".mp4" : ".m4a";
    const directory = this.previewDir;
    const finalPath = path.join(directory, `${hash}${extension}`);
    const tempPath = path.join(directory, `${hash}.tmp-${randomUUID()}${extension}`);
    return { finalPath, tempPath };
  }

  async preparePreview(mediaId: string): Promise<PreparedPreview> {
    const session = this.assertCurrent(mediaId);
    let stats;
    try {
      stats = await fs.stat(session.sourcePath);
    } catch {
      throw new AppError("fileNotFound", session.sourcePath);
    }
    try {
      await fs.mkdir(this.previewDir, { recursive: true });
    } catch (error) {
      throw new AppError("previewFailed", error instanceof Error ? error.message : String(error));
    }
    const { finalPath, tempPath } = this.previewCachePaths(session, stats);

    try {
      const existing = await fs.stat(finalPath);
      if (existing.isFile() && existing.size > 0) {
        return { url: this.tokenUrlFor(finalPath), cached: true };
      }
    } catch {
      // Generate below.
    }

    let inFlight = this.previewInFlight.get(finalPath);
    if (!inFlight) {
      inFlight = (async () => {
        try {
          await generatePreviewProxy(this.config, session.sourcePath, tempPath, {
            kind: session.info.kind,
            duration: session.info.duration,
            hasAudio: session.info.hasAudio,
            onProgress: (fraction) => {
              this.options.onPreviewProgress?.({
                mediaId: session.id,
                percent: Math.round(fraction * 100),
              });
            },
          });
          await fs.rename(tempPath, finalPath);
          return finalPath;
        } catch (error) {
          await fs.rm(tempPath, { force: true }).catch(() => undefined);
          if (error instanceof AppError) throw error;
          throw new AppError("previewFailed", error instanceof Error ? error.message : String(error));
        } finally {
          this.previewInFlight.delete(finalPath);
        }
      })();
      this.previewInFlight.set(finalPath, inFlight);
    }

    try {
      const resultPath = await inFlight;
      return { url: this.tokenUrlFor(resultPath), cached: false };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("previewFailed", error instanceof Error ? error.message : String(error));
    }
  }

  async disposeCurrent(): Promise<void> {
    const session = this.current;
    this.current = null;
    if (session?.workDir) {
      await fs.rm(session.workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async dispose(): Promise<void> {
    await this.disposeCurrent();
  }
}
