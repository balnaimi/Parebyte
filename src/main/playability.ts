export interface PlaybackStream {
  codec: string;
  pixelFormat?: string;
}

const MP4_FAMILY = new Set([".mp4", ".m4v", ".mov"]);
const H264_PIXEL_FORMATS = new Set(["yuv420p", "yuvj420p", "nv12"]);

/**
 * Conservative check for direct playback in Chromium. Anything uncertain is sent through
 * the preview proxy instead of risking a silent failure.
 */
export function isDirectPlayable(
  extension: string,
  kind: "video" | "audio",
  video: PlaybackStream | undefined,
  audio: PlaybackStream | undefined,
): boolean {
  const ext = extension.toLowerCase();
  if (kind === "video") {
    if (!video) return false;
    if (ext === ".webm") {
      if (!["vp8", "vp9", "av1"].includes(video.codec)) return false;
      if (audio && !["opus", "vorbis"].includes(audio.codec)) return false;
      return true;
    }
    if (!MP4_FAMILY.has(ext)) return false;
    if (!["h264", "vp9", "av1"].includes(video.codec)) return false;
    if (video.codec === "h264" && video.pixelFormat && !H264_PIXEL_FORMATS.has(video.pixelFormat)) {
      return false;
    }
    if (audio && !["aac", "mp3", "opus"].includes(audio.codec)) return false;
    return true;
  }

  if (!audio) return false;
  if (ext === ".mp3") return audio.codec === "mp3";
  if (ext === ".wav") return audio.codec.startsWith("pcm_");
  if (ext === ".flac") return audio.codec === "flac";
  if (ext === ".m4a" || ext === ".m4b" || ext === ".mp4" || ext === ".mov") {
    return ["aac", "mp3"].includes(audio.codec);
  }
  if (ext === ".ogg" || ext === ".oga") return ["vorbis", "opus", "flac"].includes(audio.codec);
  if (ext === ".opus") return audio.codec === "opus";
  if (ext === ".webm") return ["opus", "vorbis"].includes(audio.codec);
  return false;
}
