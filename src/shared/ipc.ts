export const IPC = {
  appInfo: "app:info",
  settingsGet: "settings:get",
  settingsSet: "settings:set",
  sessionGet: "session:get",
  sessionSet: "session:set",
  sessionSetSync: "session:set-sync",
  localesList: "locales:list",
  localesGet: "locales:get",
  mediaChoose: "media:choose",
  mediaOpenPath: "media:open-path",
  mediaWaveform: "media:waveform",
  mediaPreparePreview: "media:prepare-preview",
  dialogChooseOutput: "dialog:choose-output-folder",
  exportPlan: "export:plan",
  exportStart: "export:start",
  exportCancel: "export:cancel",
  exportProgress: "export:progress",
  exportShowInFolder: "export:show-in-folder",
  previewProgress: "preview:progress",
  updateGetState: "updates:get-state",
  updateCheck: "updates:check",
  updateDownloadStart: "updates:download-start",
  updateDownloadCancel: "updates:download-cancel",
  updateState: "updates:state",
} as const;

export interface IpcOk<T> {
  ok: true;
  value: T;
}

export interface IpcFailure {
  ok: false;
  error: {
    code: string;
    message: string;
    detail?: string;
  };
}

export type IpcResult<T> = IpcOk<T> | IpcFailure;

/**
 * contextBridge keeps Error.message when crossing isolated worlds but drops custom
 * properties. Failing IPC calls therefore encode their structured payload in the message.
 */
export const IPC_ERROR_PREFIX = "PAREBYTE_ERROR:";
