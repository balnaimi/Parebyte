export type MediaKind = "video" | "audio";

export interface StreamSummary {
  index: number;
  codec: string;
  codecLongName?: string;
  profile?: string;
  width?: number;
  height?: number;
  fps?: number;
  pixelFormat?: string;
  sampleRate?: number;
  channels?: number;
  channelLayout?: string;
  bitRate?: number;
  hasBFrames?: number;
  duration?: number;
}

export interface MediaInfo {
  id: string;
  fileName: string;
  extension: string;
  directory: string;
  sourcePath: string;
  size: number;
  duration: number;
  kind: MediaKind;
  formatName: string;
  formatLongName: string;
  bitRate?: number;
  video?: StreamSummary;
  audio?: StreamSummary;
  hasVideo: boolean;
  hasAudio: boolean;
  needsProxy: boolean;
  previewUrl: string;
  keyframes: number[];
  workApplied: boolean;
  isFlacAudio: boolean;
}

export interface WaveformData {
  peaksMin: Float32Array;
  peaksMax: Float32Array;
  peakRate: number;
}

export interface ClipSegment {
  id: string;
  name: string;
  start: number;
  end: number;
}

export interface RemovalSegment {
  id: string;
  start: number;
  end: number;
}

export type RangeTab = "clips" | "removals";

export interface SavedSession {
  mediaPath: string;
  clips: ClipSegment[];
  removals: RemovalSegment[];
  selectionStart: number | null;
  selectionEnd: number | null;
  activeTab: RangeTab;
  clipName: string;
}

export type ExportJobKind = "clip" | "remove";

export interface ExportRequest {
  mediaId: string;
  clips: ClipSegment[];
  removals: RemovalSegment[];
  outputDir: string;
  removalName: string;
  overwrite: boolean;
}

export interface PlannedOutput {
  jobIndex: number;
  kind: ExportJobKind;
  label: string;
  fileName: string;
  outputPath: string;
  duration: number;
  renamedForConflict: boolean;
  flacReencoded: boolean;
}

export interface ExportPlan {
  outputs: PlannedOutput[];
  outputDir: string;
  sourcePath: string;
  sourceName: string;
  overwrite: boolean;
  flacReencoded: boolean;
}

export interface ExportedFile extends PlannedOutput {
  size: number;
}

export interface ExportProgressEvent {
  exportId: string;
  jobIndex: number;
  jobProgress: number;
  overallProgress: number;
}

export interface ExportResult {
  success: boolean;
  canceled?: boolean;
  outputs: ExportedFile[];
  plan?: ExportPlan;
  error?: AppErrorPayload;
}

export interface AppErrorPayload {
  code: string;
  message: string;
  detail?: string;
}

export type ThemeName = "dark" | "light";

export interface Settings {
  locale: string;
  theme: ThemeName;
  stopAtSelectionEnd: boolean;
}

export interface LocaleMeta {
  code: string;
  name: string;
  direction: "ltr" | "rtl";
}

export type MessageTree = { [key: string]: string | MessageTree };

export interface LocaleBundle {
  meta: LocaleMeta;
  messages: MessageTree;
}

export interface PreparedPreview {
  url: string;
  cached: boolean;
}

export interface PreviewProgressEvent {
  mediaId: string;
  percent: number;
}

export interface AppInfo {
  version: string;
  platform: string;
  ffmpegVersion: string;
}

export type UpdateCheckStatus = "idle" | "checking" | "available" | "up-to-date" | "error";

export type UpdateDownloadStatus = "idle" | "downloading" | "verifying" | "downloaded" | "error";

export interface UpdateRelease {
  version: string;
  tag: string;
  assetName: string;
  assetUrl: string;
  assetSize: number;
  checksumUrl: string;
}

export interface UpdateDownloadState {
  status: UpdateDownloadStatus;
  progress: number;
  received: number;
  total: number;
  fileName: string | null;
  filePath: string | null;
  errorCode: string | null;
}

export interface UpdateState {
  status: UpdateCheckStatus;
  currentVersion: string;
  release: UpdateRelease | null;
  errorCode: string | null;
  download: UpdateDownloadState;
}

export interface SelectedMedia {
  path: string;
}
