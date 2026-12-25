import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock3,
  Download,
  Film,
  FolderOpen,
  Info,
  LoaderCircle,
  Music2,
  Pencil,
  Scissors,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import type {
  ExportPlan,
  ExportRequest,
  ExportResult,
  MediaInfo,
  PlannedOutput,
  ClipSegment,
  RemovalSegment,
} from "../../shared/types";
import { baseNameOf } from "../../shared/naming";
import { formatBytes, formatTime } from "../../shared/time";
import { toUiError, type UiError } from "../errors";
import { useI18n } from "../i18n";
import { Modal } from "./Modal";

interface ExportModalProps {
  media: MediaInfo;
  clips: ClipSegment[];
  removals: RemovalSegment[];
  onClose: () => void;
  pushToast: (kind: "success" | "info" | "error", message: string, detail?: string) => void;
}

type ExportStage = "configure" | "running" | "done" | "failed" | "canceled";

function errorText(
  t: (key: string) => string,
  error: { code: string } | null | undefined,
): string {
  if (!error) return t("errors.unknown");
  const key = `errors.${error.code}`;
  const value = t(key);
  return value === key ? t("errors.unknown") : value;
}

function FileKindIcon({ output, kind }: { output: PlannedOutput; kind: MediaInfo["kind"] }) {
  if (output.kind === "remove") return <Scissors size={16} aria-hidden="true" />;
  return kind === "video" ? <Film size={16} aria-hidden="true" /> : <Music2 size={16} aria-hidden="true" />;
}

interface OutputListProps {
  outputs: PlannedOutput[];
  mediaKind: MediaInfo["kind"];
  showSizes?: Record<string, number>;
  onShowInFolder?: (path: string) => void;
}

function OutputList({ outputs, mediaKind, showSizes, onShowInFolder }: OutputListProps) {
  const { t } = useI18n();
  return (
    <ul className="output-list">
      {outputs.map((output) => (
        <li key={`${output.jobIndex}-${output.fileName}`} className="output-row">
          <span className={`output-kind ${output.kind}`} aria-hidden="true">
            <FileKindIcon output={output} kind={mediaKind} />
          </span>
          <div className="output-copy">
            <div className="output-name-row">
              <span className="output-name" dir="auto" title={output.outputPath}>{output.fileName}</span>
              <span className={`output-tag ${output.kind}`}>
                {output.kind === "clip" ? t("export.clipKind") : t("export.cutoutKind")}
              </span>
              {output.renamedForConflict ? (
                <span className="output-tag warn" title={t("export.renamedTitle")}>
                  {t("export.renamedBadge")}
                </span>
              ) : null}
              {output.flacReencoded ? (
                <span className="output-tag neutral" title={t("export.flacInfo")}>
                  {t("export.flacBadge")}
                </span>
              ) : null}
            </div>
            <div className="output-meta" dir="ltr">
              <span>{formatTime(output.duration)}</span>
              {showSizes?.[output.outputPath] !== undefined ? (
                <>
                  <span className="meta-separator">·</span>
                  <span>{formatBytes(showSizes[output.outputPath])}</span>
                </>
              ) : null}
            </div>
          </div>
          {onShowInFolder ? (
            <button
              type="button"
              className="icon-button small"
              onClick={() => onShowInFolder(output.outputPath)}
              aria-label={t("export.showInFolder")}
              title={t("export.showInFolder")}
            >
              <FolderOpen size={16} />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function ExportModal({ media, clips, removals, onClose, pushToast }: ExportModalProps) {
  const { t } = useI18n();
  const [stage, setStage] = useState<ExportStage>("configure");
  const [outputDir, setOutputDir] = useState(media.directory);
  const [removalName, setRemovalName] = useState(`${baseNameOf(media.fileName)}-edited`);
  const [overwrite, setOverwrite] = useState(false);
  const [plan, setPlan] = useState<ExportPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(true);
  const [planError, setPlanError] = useState<UiError | null>(null);
  const [jobProgress, setJobProgress] = useState<number[]>([]);
  const [overallProgress, setOverallProgress] = useState(0);
  const [activeJobIndex, setActiveJobIndex] = useState(0);
  const [canceling, setCanceling] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const exportIdRef = useRef<string | null>(null);
  const totalJobsRef = useRef(0);
  const doneButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const overwriteLabelId = useId();
  const overwriteHintId = useId();

  totalJobsRef.current = plan?.outputs.length ?? 0;

  const request = useMemo<ExportRequest>(
    () => ({
      mediaId: media.id,
      clips,
      removals,
      outputDir,
      removalName,
      overwrite,
    }),
    [clips, media.id, outputDir, overwrite, removalName, removals],
  );

  useEffect(() => {
    if (stage !== "configure") return;
    let cancelled = false;
    setPlanLoading(true);
    setPlanError(null);
    const timer = window.setTimeout(async () => {
      try {
        const nextPlan = await window.parebyte.planExport(request);
        if (cancelled) return;
        setPlan(nextPlan);
        setPlanLoading(false);
      } catch (error) {
        if (cancelled) return;
        setPlan(null);
        setPlanError(toUiError(error));
        setPlanLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [request, stage]);

  useEffect(() => {
    const unsubscribe = window.parebyte.onExportProgress((event) => {
      if (event.exportId !== exportIdRef.current) return;
      setOverallProgress(event.overallProgress);
      setActiveJobIndex(event.jobIndex);
      setJobProgress((current) => {
        const next = Array.from({ length: totalJobsRef.current }, (_, index) => current[index] ?? 0);
        next[event.jobIndex] = event.jobProgress;
        return next;
      });
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (stage === "done" || stage === "failed" || stage === "canceled") {
      doneButtonRef.current?.focus();
    } else if (stage === "running") {
      cancelButtonRef.current?.focus();
    }
  }, [stage]);

  const chooseFolder = async () => {
    try {
      const selected = await window.parebyte.chooseOutputFolder(
        { title: t("dialog.chooseOutputFolder") },
        outputDir,
      );
      if (selected) setOutputDir(selected);
    } catch (error) {
      const uiError = toUiError(error);
      pushToast("error", t("errors.chooseFolderFailed"), uiError.message);
    }
  };

  const startExport = async () => {
    if (!plan || planLoading || planError || plan.outputs.length === 0) return;
    if (exportIdRef.current) return;
    const exportId = crypto.randomUUID();
    exportIdRef.current = exportId;
    setStage("running");
    setResult(null);
    setCanceling(false);
    setOverallProgress(0);
    setActiveJobIndex(0);
    setJobProgress(Array.from({ length: plan.outputs.length }, () => 0));
    try {
      const exportResult = await window.parebyte.startExport(request, exportId);
      exportIdRef.current = null;
      setResult(exportResult);
      setStage(exportResult.success ? "done" : exportResult.canceled ? "canceled" : "failed");
    } catch (error) {
      exportIdRef.current = null;
      const uiError = toUiError(error);
      setResult({
        success: false,
        outputs: [],
        plan,
        error: { code: uiError.code, message: uiError.message, detail: uiError.detail },
      });
      setStage("failed");
    } finally {
      setCanceling(false);
    }
  };

  const cancelExport = async () => {
    if (!exportIdRef.current || canceling) return;
    setCanceling(true);
    try {
      await window.parebyte.cancelExport(exportIdRef.current);
    } catch (error) {
      setCanceling(false);
      const uiError = toUiError(error);
      pushToast("error", t("errors.cancelExportFailed"), uiError.message);
    }
  };

  const showInFolder = (outputPath: string) => {
    void window.parebyte.showInFolder(outputPath).catch((error) => {
      const uiError = toUiError(error);
      pushToast("error", errorText(t, uiError), uiError.detail);
    });
  };

  const title =
    stage === "running"
      ? t("export.exporting")
      : stage === "done"
        ? t("export.completeTitle")
        : stage === "failed"
          ? t("export.failedTitle")
          : stage === "canceled"
            ? t("export.canceledTitle")
            : t("export.title");

  const subtitle =
    stage === "running"
      ? t("export.exportingSubtitle")
      : stage === "done"
        ? t("export.completeBody")
        : stage === "canceled"
          ? t("export.canceledBody")
          : stage === "configure"
            ? t("export.subtitle")
            : undefined;

  const headerIcon =
    stage === "running" ? (
      <LoaderCircle size={20} className="spin" />
    ) : stage === "done" ? (
      <CheckCircle2 size={20} />
    ) : stage === "failed" ? (
      <TriangleAlert size={20} />
    ) : stage === "canceled" ? (
      <XCircle size={20} />
    ) : (
      <Download size={20} />
    );

  const resultOutputs = result?.outputs ?? [];
  const resultSizes = Object.fromEntries(resultOutputs.map((output) => [output.outputPath, output.size]));

  const footer =
    stage === "configure" ? (
      <>
        <button type="button" className="secondary-button" onClick={onClose}>
          {t("common.cancel")}
        </button>
        <button
          type="button"
          className="primary-button"
          onClick={startExport}
          disabled={!plan || planLoading || Boolean(planError) || plan.outputs.length === 0}
          data-testid="export-start"
        >
          <Download size={16} aria-hidden="true" />
          <span>{t("export.start")}</span>
        </button>
      </>
    ) : stage === "running" ? (
      <button
        ref={cancelButtonRef}
        type="button"
        className="danger-outline-button"
        onClick={cancelExport}
        disabled={canceling}
        data-testid="export-cancel"
      >
        {canceling ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <XCircle size={16} aria-hidden="true" />}
        <span>{canceling ? t("export.canceling") : t("export.cancelExport")}</span>
      </button>
    ) : (
      <button
        ref={doneButtonRef}
        type="button"
        className="primary-button"
        onClick={onClose}
        data-testid="export-done"
      >
        {t("common.done")}
      </button>
    );

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      icon={headerIcon}
      size="medium"
      onClose={stage === "running" ? undefined : onClose}
      closable={stage !== "running"}
      footer={footer}
      testId="export-modal"
    >
      {stage === "configure" ? (
        <div className="export-configure">
          <div className="export-option-row">
            <div className="export-option-copy">
              <span className="field-label">{t("export.outputFolder")}</span>
              <span className="folder-path" title={outputDir} dir="auto">{outputDir}</span>
            </div>
            <button
              type="button"
              className="secondary-button compact"
              onClick={chooseFolder}
              data-testid="export-change-folder"
            >
              <Pencil size={14} aria-hidden="true" />
              <span>{t("export.changeFolder")}</span>
            </button>
          </div>

          {removals.length > 0 ? (
            <div className="export-option-row">
              <div className="export-option-copy fileName-field">
                <label className="field-label" htmlFor="export-cutout-name">{t("export.cutoutName")}</label>
                <div className="fileName-input-wrap" dir="ltr">
                  <input
                    id="export-cutout-name"
                    type="text"
                    value={removalName}
                    onChange={(event) => setRemovalName(event.target.value)}
                    maxLength={100}
                    spellCheck={false}
                    autoComplete="off"
                    dir="auto"
                    data-testid="export-cutout-name"
                  />
                  <span className="fileName-extension">{media.extension}</span>
                </div>
              </div>
            </div>
          ) : null}

          <div className="export-switch-row">
            <div className="export-option-copy">
              <span className="field-label" id={overwriteLabelId}>{t("export.overwrite")}</span>
              <span className="field-hint" id={overwriteHintId}>{t("export.overwriteHint")}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={overwrite}
              aria-labelledby={overwriteLabelId}
              aria-describedby={overwriteHintId}
              className={`switch ${overwrite ? "is-on" : ""}`}
              onClick={() => setOverwrite((current) => !current)}
              data-testid="export-overwrite"
            >
              <span className="switch-thumb" />
            </button>
          </div>

          <div className="export-section-heading">
            <h3>{t("export.filesHeading")}</h3>
            <span className="count-badge">{plan?.outputs.length ?? 0}</span>
          </div>

          {planError ? (
            <div className="plan-error" role="alert">
              <TriangleAlert size={18} aria-hidden="true" />
              <div>
                <strong>{t("export.planErrorTitle")}</strong>
                <p>{errorText(t, planError)}</p>
              </div>
            </div>
          ) : !plan ? (
            <div className="plan-loading" aria-live="polite">
              <LoaderCircle size={18} className="spin" aria-hidden="true" />
              <span>{t("export.loadingPlan")}</span>
            </div>
          ) : (
            <div className={planLoading ? "plan-stale" : ""}>
              <OutputList outputs={plan.outputs} mediaKind={media.kind} />
            </div>
          )}

          <div className="info-callout">
            <Info size={16} aria-hidden="true" />
            <div>
              <p>{media.kind === "video" ? t("export.videoLosslessInfo") : t("export.audioLosslessInfo")}</p>
              {plan?.flacReencoded ? <p>{t("export.flacInfo")}</p> : null}
            </div>
          </div>
        </div>
      ) : null}

      {stage === "running" ? (
        <div className="export-running">
          <div className="overall-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overallProgress * 100)} aria-label={t("export.overallProgress")}>
            <div className="overall-progress-head">
              <span>{t("export.overallProgress")}</span>
              <strong>{Math.round(overallProgress * 100)}%</strong>
            </div>
            <div className="progress-track">
              <span style={{ width: `${Math.round(overallProgress * 100)}%` }} />
            </div>
          </div>
          <ul className="export-job-list">
            {plan?.outputs.map((output, index) => {
              const progress = jobProgress[index] ?? 0;
              const complete = progress >= 0.999;
              const active = index === activeJobIndex && !complete;
              return (
                <li key={`${output.jobIndex}-${output.fileName}`} className={`export-job ${complete ? "is-complete" : active ? "is-active" : ""}`}>
                  <span className="job-status" aria-hidden="true">
                    {complete ? <CheckCircle2 size={18} /> : active ? <LoaderCircle size={18} className="spin" /> : <Clock3 size={18} />}
                  </span>
                  <div className="job-copy">
                    <span className="job-name" dir="auto" title={output.outputPath}>{output.fileName}</span>
                    <span className="job-meta">
                      {complete
                        ? t("export.jobDone")
                        : active
                          ? `${Math.round(progress * 100)}%`
                          : t("export.jobPending")}
                    </span>
                  </div>
                  <span className={`job-kind-dot ${output.kind}`} aria-hidden="true" />
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {stage === "done" || stage === "failed" || stage === "canceled" ? (
        <div className="export-result">
          {stage === "failed" ? (
            <div className="export-error" role="alert">
              <TriangleAlert size={20} aria-hidden="true" />
              <div>
                <strong>{errorText(t, result?.error)}</strong>
                {result?.error?.detail ? (
                  <details>
                    <summary>{t("export.technicalDetails")}</summary>
                    <pre dir="ltr">{result.error.detail}</pre>
                  </details>
                ) : null}
              </div>
            </div>
          ) : null}

          {stage === "canceled" ? (
            <div className="export-canceled-note" role="status">
              <XCircle size={18} aria-hidden="true" />
              <span>{resultOutputs.length > 0 ? t("export.canceledPartial") : t("export.canceledBody")}</span>
            </div>
          ) : null}

          <div className="result-folder">
            <FolderOpen size={15} aria-hidden="true" />
            <span className="folder-path" title={outputDir} dir="auto">{outputDir}</span>
          </div>

          {resultOutputs.length > 0 ? (
            <>
              {stage !== "done" ? (
                <div className="export-section-heading">
                  <h3>{t("export.completedFiles")}</h3>
                </div>
              ) : null}
              <OutputList
                outputs={resultOutputs}
                mediaKind={media.kind}
                showSizes={resultSizes}
                onShowInFolder={showInFolder}
              />
            </>
          ) : stage === "done" ? (
            <p className="export-empty-result">{t("export.noFiles")}</p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
