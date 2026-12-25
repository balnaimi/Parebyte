import { existsSync, promises as fs } from "node:fs";
import path from "node:path";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  protocol,
  session,
  shell,
} from "electron";
import { APP_NAME, MEDIA_SCHEME, SUPPORTED_EXTENSIONS } from "../shared/constants";
import { IPC } from "../shared/ipc";
import type {
  ExportProgressEvent,
  ExportRequest,
  LocaleBundle,
  LocaleMeta,
  Settings,
} from "../shared/types";
import { AppError, toErrorPayload } from "./errors";
import { runExport, prepareExport } from "./exporter";
import { getFfmpegVersion } from "./ffmpeg";
import { LocaleStore } from "./locales";
import { MediaService } from "./mediaService";
import { registerMediaProtocol } from "./protocol";
import { LastSessionStore } from "./lastSession";
import { SettingsStore } from "./settings";
import { DEFAULT_UPDATE_API_URL, UpdateService } from "./updateService";

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

app.setName(APP_NAME);

let mainWindow: BrowserWindow | null = null;
let settingsStore: SettingsStore;
let lastSessionStore: LastSessionStore;
let localeStore: LocaleStore;
let mediaService: MediaService;
let updateService: UpdateService | null = null;
let updateInitialTimer: NodeJS.Timeout | null = null;
let updateInterval: NodeJS.Timeout | null = null;
let activeWaveform: AbortController | null = null;
let activeExport: { exportId: string; controller: AbortController } | null = null;
let lastOpenDirectory: string | undefined;
let ffmpegVersion = "";
let windowBackgroundColor = "#070b10";
let engineConfig = { ffmpegPath: "", ffprobePath: "", tempRoot: "" } as {
  ffmpegPath: string;
  ffprobePath: string;
  tempRoot: string;
};

function resolveBinary(name: "ffmpeg" | "ffprobe"): string {
  const envName = name === "ffmpeg" ? "PAREBYTE_FFMPEG_PATH" : "PAREBYTE_FFPROBE_PATH";
  const envValue = process.env[envName];
  if (envValue && existsSync(envValue)) return envValue;
  if (app.isPackaged) {
    const bundled = path.join(process.resourcesPath, "bin", name);
    if (existsSync(bundled)) return bundled;
    throw new Error(`Bundled ${name} binary not found at ${bundled}`);
  }
  if (name === "ffmpeg") {
    const local = path.join(app.getAppPath(), "node_modules", "ffmpeg-static", "ffmpeg");
    if (existsSync(local)) return local;
  } else {
    const local = path.join(app.getAppPath(), "vendor", "bin", "ffprobe");
    if (existsSync(local)) return local;
  }
  return name;
}

function resolveLocaleDirectory(): string {
  if (app.isPackaged) return path.join(process.resourcesPath, "locales");
  return path.join(app.getAppPath(), "resources", "locales");
}

function resolveRendererIndex(): string {
  return path.join(app.getAppPath(), "dist", "renderer", "index.html");
}

function resolvePreload(): string {
  return path.join(__dirname, "..", "preload", "preload.js");
}

const UPDATE_CHECK_INITIAL_DELAY_MS = 1500;
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function resolveUpdateEndpoint(): string {
  const override = process.env.PAREBYTE_UPDATE_API_URL?.trim();
  return override || DEFAULT_UPDATE_API_URL;
}

function resolveUpdateDownloadDirectory(): string {
  const override = process.env.PAREBYTE_UPDATE_DOWNLOAD_DIR?.trim();
  return override || app.getPath("downloads");
}

function scheduleUpdateChecks(): void {
  if (!updateService) return;
  if (!app.isPackaged && !process.env.PAREBYTE_UPDATE_API_URL?.trim()) return;
  updateInitialTimer = setTimeout(() => {
    updateInitialTimer = null;
    void updateService?.checkForUpdates().catch((error) => {
      console.error("Parebyte update check failed:", error);
    });
  }, UPDATE_CHECK_INITIAL_DELAY_MS);
  updateInterval = setInterval(() => {
    void updateService?.checkForUpdates().catch((error) => {
      console.error("Parebyte update check failed:", error);
    });
  }, UPDATE_CHECK_INTERVAL_MS);
}

function getWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

function sendToWindow(channel: string, payload: unknown): void {
  const window = getWindow();
  if (window) window.webContents.send(channel, payload);
}

function handleIpc<TArgs extends unknown[], TResult>(
  channel: string,
  handler: (...args: TArgs) => Promise<TResult> | TResult,
): void {
  ipcMain.handle(channel, async (_event, ...args: unknown[]) => {
    try {
      const value = await handler(...(args as TArgs));
      return { ok: true, value };
    } catch (error) {
      if (!(error instanceof AppError)) {
        console.error(`IPC ${channel} failed:`, error);
      }
      return { ok: false, error: toErrorPayload(error) };
    }
  });
}

function assertNoActiveExport(): void {
  if (activeExport) throw new AppError("busy");
}

function normaliseDialogLabels(value: unknown): { title?: string; mediaFiles?: string } {
  if (typeof value !== "object" || value === null) return {};
  const record = value as Record<string, unknown>;
  return {
    title: typeof record.title === "string" ? record.title : undefined,
    mediaFiles: typeof record.mediaFiles === "string" ? record.mediaFiles : undefined,
  };
}

function normaliseOutputDialogLabels(value: unknown): { title?: string } {
  if (typeof value !== "object" || value === null) return {};
  const record = value as Record<string, unknown>;
  return { title: typeof record.title === "string" ? record.title : undefined };
}

async function finishOpening(openPromise: Promise<import("../shared/types").MediaInfo>) {
  const info = await openPromise;
  if (activeWaveform) {
    activeWaveform.abort();
    activeWaveform = null;
  }
  lastOpenDirectory = info.directory;
  return info;
}

function registerIpcHandlers(): void {
  handleIpc(IPC.appInfo, async () => {
    if (!ffmpegVersion) ffmpegVersion = await getFfmpegVersion(engineConfig.ffmpegPath);
    return {
      version: app.getVersion(),
      platform: process.platform,
      ffmpegVersion,
    };
  });

  handleIpc(IPC.settingsGet, () => settingsStore.get());
  handleIpc(IPC.settingsSet, async (patch: Partial<Settings>) => {
    if (typeof patch !== "object" || patch === null) throw new AppError("invalidRequest");
    const updated = await settingsStore.update(patch);
    nativeTheme.themeSource = updated.theme === "light" ? "light" : "dark";
    return updated;
  });
  handleIpc(IPC.sessionGet, () => lastSessionStore.load());
  handleIpc(IPC.sessionSet, async (session: unknown) => {
    await lastSessionStore.save(session);
  });
  ipcMain.on(IPC.sessionSetSync, (event, session: unknown) => {
    event.returnValue = lastSessionStore.saveSync(session);
  });

  handleIpc(IPC.localesList, async (): Promise<LocaleMeta[]> => localeStore.list());
  handleIpc(IPC.localesGet, async (code: string): Promise<LocaleBundle> => {
    if (typeof code !== "string") throw new AppError("invalidRequest");
    return localeStore.get(code);
  });

  handleIpc(IPC.mediaChoose, async (rawLabels: unknown) => {
    assertNoActiveExport();
    const labels = normaliseDialogLabels(rawLabels);
    const window = getWindow();
    if (!window) throw new AppError("openFailed", "Window is not available");
    const result = await dialog.showOpenDialog(window, {
      title: labels.title,
      defaultPath: lastOpenDirectory,
      properties: ["openFile"],
      filters: [
        {
          name: labels.mediaFiles || "Supported media",
          extensions: [...SUPPORTED_EXTENSIONS],
        },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return finishOpening(mediaService.open(result.filePaths[0]));
  });

  handleIpc(IPC.mediaOpenPath, async (filePath: string) => {
    assertNoActiveExport();
    if (typeof filePath !== "string" || !filePath) throw new AppError("openFailed");
    return finishOpening(mediaService.open(filePath));
  });

  handleIpc(IPC.mediaWaveform, async (mediaId: string) => {
    if (typeof mediaId !== "string") throw new AppError("invalidRequest");
    if (activeWaveform) activeWaveform.abort();
    const controller = new AbortController();
    activeWaveform = controller;
    try {
      return await mediaService.extractWaveform(mediaId, controller.signal);
    } finally {
      if (activeWaveform === controller) activeWaveform = null;
    }
  });

  handleIpc(IPC.mediaPreparePreview, async (mediaId: string) => {
    if (typeof mediaId !== "string") throw new AppError("invalidRequest");
    return mediaService.preparePreview(mediaId);
  });

  handleIpc(
    IPC.dialogChooseOutput,
    async (rawLabels: unknown, currentDir: unknown): Promise<string | null> => {
      const labels = normaliseOutputDialogLabels(rawLabels);
      const window = getWindow();
      if (!window) throw new AppError("invalidRequest");
      const result = await dialog.showOpenDialog(window, {
        title: labels.title,
        defaultPath: typeof currentDir === "string" && currentDir ? currentDir : undefined,
        properties: ["openDirectory", "createDirectory"],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    },
  );

  handleIpc(IPC.exportPlan, async (request: ExportRequest) => {
    if (!request || typeof request !== "object") throw new AppError("invalidRequest");
    const session = mediaService.current;
    if (!session || request.mediaId !== session.id) throw new AppError("mediaNotOpen");
    const prepared = await prepareExport(session, request);
    return prepared.plan;
  });

  handleIpc(IPC.exportStart, async (request: ExportRequest, exportId: string) => {
    if (activeExport) throw new AppError("busy");
    if (!request || typeof request !== "object" || typeof exportId !== "string" || !exportId) {
      throw new AppError("invalidRequest");
    }
    const session = mediaService.current;
    if (!session || request.mediaId !== session.id) throw new AppError("mediaNotOpen");

    const controller = new AbortController();
    const active = { exportId, controller };
    activeExport = active;
    try {
      const prepared = await prepareExport(session, request);
      const totalJobs = Math.max(prepared.jobs.length, 1);
      const emitProgress = (event: ExportProgressEvent) => {
        sendToWindow(IPC.exportProgress, event);
      };
      emitProgress({
        exportId,
        jobIndex: 0,
        jobProgress: 0,
        overallProgress: 0,
      });
      const result = await runExport({
        config: engineConfig,
        session,
        prepared,
        signal: controller.signal,
        onProgress: (jobIndex, jobProgress) => {
          emitProgress({
            exportId,
            jobIndex,
            jobProgress,
            overallProgress: Math.min(1, (jobIndex + jobProgress) / totalJobs),
          });
        },
      });
      return result;
    } finally {
      if (activeExport === active) activeExport = null;
    }
  });

  handleIpc(IPC.exportCancel, async (exportId: string) => {
    if (typeof exportId !== "string") throw new AppError("invalidRequest");
    if (activeExport && activeExport.exportId === exportId) {
      activeExport.controller.abort();
      return true;
    }
    return false;
  });

  handleIpc(IPC.exportShowInFolder, async (filePath: string) => {
    if (typeof filePath !== "string" || !filePath) throw new AppError("invalidRequest");
    try {
      await fs.access(filePath);
    } catch {
      throw new AppError("fileNotFound", filePath);
    }
    shell.showItemInFolder(filePath);
  });

  handleIpc(IPC.updateGetState, () => {
    if (!updateService) throw new AppError("invalidRequest");
    return updateService.getState();
  });
  handleIpc(IPC.updateCheck, async () => {
    if (!updateService) throw new AppError("invalidRequest");
    return updateService.checkForUpdates();
  });
  handleIpc(IPC.updateDownloadStart, () => {
    if (!updateService) throw new AppError("invalidRequest");
    updateService.startDownload();
  });
  handleIpc(IPC.updateDownloadCancel, () => {
    if (!updateService) return false;
    return updateService.cancelDownload();
  });
}

async function createWindow(): Promise<void> {
  const preloadPath = resolvePreload();
  const iconCandidates = [
    path.join(process.resourcesPath, "icon.png"),
    path.join(app.getAppPath(), "resources", "icon.png"),
  ];
  const icon = iconCandidates.find((candidate) => existsSync(candidate));
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: windowBackgroundColor,
    title: APP_NAME,
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  mainWindow = window;
  Menu.setApplicationMenu(null);

  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, navigationUrl) => {
    if (navigationUrl !== window.webContents.getURL()) event.preventDefault();
  });
  window.on("ready-to-show", () => window.show());
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  window.webContents.on("render-process-gone", (_event, details) => {
    console.error("Renderer process ended:", details.reason);
  });

  await window.loadFile(resolveRendererIndex());
}

async function bootstrap(): Promise<void> {
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.on("will-download", (event) => event.preventDefault());

  engineConfig = {
    ffmpegPath: resolveBinary("ffmpeg"),
    ffprobePath: resolveBinary("ffprobe"),
    tempRoot: path.join(app.getPath("temp"), "parebyte"),
  };
  settingsStore = new SettingsStore(app.getPath("userData"));
  lastSessionStore = new LastSessionStore(app.getPath("userData"));
  localeStore = new LocaleStore(resolveLocaleDirectory());
  const settings = await settingsStore.load();
  nativeTheme.themeSource = settings.theme === "light" ? "light" : "dark";
  windowBackgroundColor = settings.theme === "light" ? "#edf3f8" : "#070b10";

  await fs.mkdir(path.join(engineConfig.tempRoot as string, "work"), { recursive: true });
  await fs.mkdir(path.join(app.getPath("userData"), "preview-cache"), { recursive: true });

  mediaService = new MediaService(engineConfig, {
    workRoot: path.join(engineConfig.tempRoot as string, "work"),
    previewCacheDir: path.join(app.getPath("userData"), "preview-cache"),
    onPreviewProgress: (event) => sendToWindow(IPC.previewProgress, event),
  });
  updateService = new UpdateService({
    currentVersion: app.getVersion(),
    endpoint: resolveUpdateEndpoint(),
    downloadDir: resolveUpdateDownloadDirectory(),
    userAgent: `Parebyte/${app.getVersion()}`,
    onState: (state) => sendToWindow(IPC.updateState, state),
  });

  registerMediaProtocol(mediaService);
  registerIpcHandlers();
  await createWindow();
  scheduleUpdateChecks();
}

app.whenReady().then(async () => {
  try {
    await bootstrap();
  } catch (error) {
    console.error("Parebyte failed to start:", error);
    dialog.showErrorBox(
      `${APP_NAME} could not start`,
      error instanceof Error ? error.message : String(error),
    );
    app.quit();
  }
});

app.on("activate", async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    await createWindow().catch((error) => console.error("Could not create window:", error));
  }
});

app.on("window-all-closed", () => {
  if (activeExport) activeExport.controller.abort();
  if (activeWaveform) activeWaveform.abort();
  void mediaService?.dispose();
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  if (activeExport) activeExport.controller.abort();
  if (activeWaveform) activeWaveform.abort();
  if (updateInitialTimer) clearTimeout(updateInitialTimer);
  if (updateInterval) clearInterval(updateInterval);
  updateService?.dispose();
});
