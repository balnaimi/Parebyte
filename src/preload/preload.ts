import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { ParebyteApi } from "../shared/api";
import { IPC, IPC_ERROR_PREFIX, type IpcResult } from "../shared/ipc";
import type {
  ExportProgressEvent,
  PreviewProgressEvent,
  UpdateState,
} from "../shared/types";

async function invokeResult<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>;
  if (result.ok) return result.value;
  const error = new Error(`${IPC_ERROR_PREFIX}${JSON.stringify(result.error)}`);
  error.name = "AppError";
  throw error;
}

const api: ParebyteApi = {
  getAppInfo: () => invokeResult(IPC.appInfo),
  getSettings: () => invokeResult(IPC.settingsGet),
  saveSettings: (patch) => invokeResult(IPC.settingsSet, patch),
  getSavedSession: () => invokeResult(IPC.sessionGet),
  saveSession: (session) => invokeResult(IPC.sessionSet, session),
  saveSessionSync: (session) => {
    ipcRenderer.sendSync(IPC.sessionSetSync, session);
  },
  listLocales: () => invokeResult(IPC.localesList),
  getLocale: (code) => invokeResult(IPC.localesGet, code),
  chooseMedia: (labels) => invokeResult(IPC.mediaChoose, labels),
  openMedia: (filePath) => invokeResult(IPC.mediaOpenPath, filePath),
  getWaveform: (mediaId) => invokeResult(IPC.mediaWaveform, mediaId),
  preparePreview: (mediaId) => invokeResult(IPC.mediaPreparePreview, mediaId),
  chooseOutputFolder: (labels, currentDir) =>
    invokeResult(IPC.dialogChooseOutput, labels, currentDir),
  planExport: (request) => invokeResult(IPC.exportPlan, request),
  startExport: (request, exportId) => invokeResult(IPC.exportStart, request, exportId),
  cancelExport: (exportId) => invokeResult(IPC.exportCancel, exportId),
  showInFolder: (filePath) => invokeResult(IPC.exportShowInFolder, filePath),
  getUpdateState: () => invokeResult(IPC.updateGetState),
  checkForUpdates: () => invokeResult(IPC.updateCheck),
  startUpdateDownload: () => invokeResult(IPC.updateDownloadStart),
  cancelUpdateDownload: () => invokeResult(IPC.updateDownloadCancel),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onExportProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ExportProgressEvent) =>
      listener(payload);
    ipcRenderer.on(IPC.exportProgress, handler);
    return () => ipcRenderer.removeListener(IPC.exportProgress, handler);
  },
  onPreviewProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: PreviewProgressEvent) =>
      listener(payload);
    ipcRenderer.on(IPC.previewProgress, handler);
    return () => ipcRenderer.removeListener(IPC.previewProgress, handler);
  },
  onUpdateState: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: UpdateState) => listener(payload);
    ipcRenderer.on(IPC.updateState, handler);
    return () => ipcRenderer.removeListener(IPC.updateState, handler);
  },
};

contextBridge.exposeInMainWorld("parebyte", api);
