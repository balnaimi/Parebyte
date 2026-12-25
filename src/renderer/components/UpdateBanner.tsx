import {
  CheckCircle2,
  CloudDownload,
  Download,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
  X,
} from "lucide-react";
import type { UpdateState } from "../../shared/types";
import { useI18n } from "../i18n";

interface UpdateBannerProps {
  state: UpdateState;
  onDownload: () => void;
  onCancel: () => void;
  onDismiss: () => void;
  onShowInFolder: (filePath: string) => void;
}

export function UpdateBanner({
  state,
  onDownload,
  onCancel,
  onDismiss,
  onShowInFolder,
}: UpdateBannerProps) {
  const { t } = useI18n();
  const release = state.release;
  if (!release) return null;

  const download = state.download;
  const active = download.status === "downloading" || download.status === "verifying";
  const checking = state.status === "checking";
  const percent = Math.round(Math.min(1, Math.max(0, download.progress)) * 100);
  const folderPath = download.filePath;

  let title = t("updates.availableTitle");
  let detail = t("updates.availableDetail", {
    version: release.version,
    current: state.currentVersion,
  });
  if (download.status === "downloading") {
    title = t("updates.downloadingTitle", { version: release.version });
    detail = t("updates.downloadingDetail");
  } else if (download.status === "verifying") {
    title = t("updates.verifyingTitle");
    detail = t("updates.verifyingDetail");
  } else if (download.status === "downloaded") {
    title = t("updates.downloadedTitle");
    detail = t("updates.downloadedDetail", { version: release.version });
  } else if (download.status === "error") {
    title = t("updates.errorTitle");
    const key = `errors.${download.errorCode ?? "updateDownloadFailed"}`;
    const message = t(key);
    detail = message === key ? t("errors.updateDownloadFailed") : message;
  }

  const Icon =
    download.status === "downloaded"
      ? CheckCircle2
      : download.status === "error"
        ? TriangleAlert
        : download.status === "verifying"
          ? LoaderCircle
          : CloudDownload;

  return (
    <div
      className="update-banner"
      data-testid="update-banner"
      data-status={download.status}
      role="region"
      aria-label={t("updates.regionLabel")}
    >
      <span className="update-banner-icon" aria-hidden="true">
        <Icon size={20} className={download.status === "verifying" ? "spin" : undefined} />
      </span>
      <div className="update-banner-copy" aria-live="polite">
        <strong>{title}</strong>
        {detail ? <span>{detail}</span> : null}
        {active ? (
          <div
            className="update-progress"
            data-testid="update-progress"
            role="progressbar"
            aria-label={title}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
        ) : null}
      </div>
      <div className="update-banner-actions">
        {download.status === "idle" ? (
          <button
            type="button"
            className="primary-button compact"
            onClick={onDownload}
            disabled={checking}
            data-testid="update-download"
          >
            <Download size={15} aria-hidden="true" />
            <span>{t("updates.download")}</span>
          </button>
        ) : null}
        {active ? (
          <>
            <span className="update-percent" aria-hidden="true">{percent}%</span>
            <button
              type="button"
              className="secondary-button compact"
              onClick={onCancel}
              data-testid="update-cancel"
            >
              {t("common.cancel")}
            </button>
          </>
        ) : null}
        {download.status === "downloaded" && folderPath ? (
          <button
            type="button"
            className="secondary-button compact"
            onClick={() => onShowInFolder(folderPath)}
            data-testid="update-show-folder"
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>{t("updates.showInFolder")}</span>
          </button>
        ) : null}
        {download.status === "error" ? (
          <button
            type="button"
            className="primary-button compact"
            onClick={onDownload}
            data-testid="update-retry"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{t("updates.retry")}</span>
          </button>
        ) : null}
        {!active ? (
          <button
            type="button"
            className="icon-button small"
            onClick={onDismiss}
            aria-label={t("updates.dismiss")}
            title={t("updates.dismiss")}
            data-testid="update-dismiss"
          >
            <X size={15} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
