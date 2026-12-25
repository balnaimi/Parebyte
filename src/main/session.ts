import type { MediaInfo } from "../shared/types";

export interface MediaSession {
  id: string;
  sourcePath: string;
  /** File used for cut operations. Matroska/WebM sources are normalized first. */
  effectivePath: string;
  effectiveExtension: string;
  targetExtension: string;
  workDir?: string;
  workApplied: boolean;
  workContainer?: "mp4" | "mkv";
  requiresMatroskaSeekCompensation: boolean;
  isFlacAudio: boolean;
  info: MediaInfo;
}

/**
 * Matroska stores timestamps with codec reordering delay. This threshold mirrors the
 * safe offset used by established lossless cutters for B-frame Matroska fallback paths.
 */
export const MATROSKA_SEEK_COMPENSATION = 3 / 23 + 0.001;
