import type {
  AppInfo,
  ExportPlan,
  ExportProgressEvent,
  ExportRequest,
  ExportResult,
  LocaleBundle,
  LocaleMeta,
  MediaInfo,
  PreparedPreview,
  PreviewProgressEvent,
  SavedSession,
  Settings,
  UpdateState,
  WaveformData,
} from "./types";

export interface OpenDialogLabels {
  title: string;
  mediaFiles: string;
}

export interface OutputDialogLabels {
  title: string;
}

export interface ParebyteApi {
  getAppInfo(): Promise<AppInfo>;
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
  getSavedSession(): Promise<SavedSession | null>;
  saveSession(session: SavedSession): Promise<void>;
  saveSessionSync(session: SavedSession): void;
  listLocales(): Promise<LocaleMeta[]>;
  getLocale(code: string): Promise<LocaleBundle>;
  chooseMedia(labels: OpenDialogLabels): Promise<MediaInfo | null>;
  openMedia(filePath: string): Promise<MediaInfo>;
  getWaveform(mediaId: string): Promise<WaveformData>;
  preparePreview(mediaId: string): Promise<PreparedPreview>;
  chooseOutputFolder(labels: OutputDialogLabels, currentDir?: string): Promise<string | null>;
  planExport(request: ExportRequest): Promise<ExportPlan>;
  startExport(request: ExportRequest, exportId: string): Promise<ExportResult>;
  cancelExport(exportId: string): Promise<boolean>;
  showInFolder(filePath: string): Promise<void>;
  getUpdateState(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  startUpdateDownload(): Promise<void>;
  cancelUpdateDownload(): Promise<boolean>;
  getPathForFile(file: File): string;
  onExportProgress(listener: (event: ExportProgressEvent) => void): () => void;
  onPreviewProgress(listener: (event: PreviewProgressEvent) => void): () => void;
  onUpdateState(listener: (state: UpdateState) => void): () => void;
}
