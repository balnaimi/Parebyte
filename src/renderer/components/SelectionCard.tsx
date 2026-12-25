import { useEffect, useId, useState } from "react";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Clock3,
  Info,
  Plus,
  Scissors,
  X,
} from "lucide-react";
import { formatTime, parseTime } from "../../shared/time";
import {
  MIN_SEGMENT_DURATION,
  clampRange,
  effectiveClipRange,
  effectiveRemovalRange,
} from "../../shared/segments";
import { useI18n } from "../i18n";

interface SelectionCardProps {
  duration: number;
  hasVideo: boolean;
  keyframes: number[];
  selectionStart: number | null;
  selectionEnd: number | null;
  clipName: string;
  onClipNameChange: (name: string) => void;
  onSelectionChange: (start: number | null, end: number | null) => void;
  onSetIn: () => void;
  onSetOut: () => void;
  onClearSelection: () => void;
  onAddClip: () => void;
  onAddRemoval: () => void;
}

interface TimeFieldProps {
  id: string;
  label: string;
  value: number | null;
  duration: number;
  onChange: (value: number) => void;
  invalidMessage: string;
  testId: string;
}

function TimeField({ id, label, value, duration, onChange, invalidMessage, testId }: TimeFieldProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(value === null ? "" : formatTime(value));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(value === null ? "" : formatTime(value));
    setInvalid(false);
  }, [value]);

  const commit = () => {
    if (!draft.trim()) {
      setInvalid(false);
      setDraft(value === null ? "" : formatTime(value));
      return;
    }
    const parsed = parseTime(draft);
    if (parsed === null) {
      setInvalid(true);
      return;
    }
    const next = clampRange({ start: parsed, end: parsed }, duration).start;
    setInvalid(false);
    onChange(next);
    setDraft(formatTime(next));
  };

  return (
    <div className={`time-field ${invalid ? "is-invalid" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        dir="ltr"
        spellCheck={false}
        autoComplete="off"
        value={draft}
        placeholder={t("selection.timePlaceholder")}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          setInvalid(false);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        data-testid={testId}
      />
      {invalid ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {invalidMessage}
        </span>
      ) : null}
    </div>
  );
}

export function SelectionCard({
  duration,
  hasVideo,
  keyframes,
  selectionStart,
  selectionEnd,
  clipName,
  onClipNameChange,
  onSelectionChange,
  onSetIn,
  onSetOut,
  onClearSelection,
  onAddClip,
  onAddRemoval,
}: SelectionCardProps) {
  const { t } = useI18n();
  const nameId = useId();
  const hasBoth = selectionStart !== null && selectionEnd !== null;
  const rangeLength = hasBoth ? selectionEnd - selectionStart : null;
  const validRange = hasBoth && rangeLength !== null && rangeLength >= MIN_SEGMENT_DURATION;
  const hasPartial = (selectionStart !== null) !== (selectionEnd !== null);
  const hasAny = selectionStart !== null || selectionEnd !== null;

  const clipSnapStart =
    hasVideo && validRange && selectionStart !== null && selectionEnd !== null
      ? effectiveClipRange({ start: selectionStart, end: selectionEnd }, duration, keyframes, hasVideo).start
      : null;
  const removalSnapEnd =
    hasVideo && validRange && selectionStart !== null && selectionEnd !== null
      ? effectiveRemovalRange({ start: selectionStart, end: selectionEnd }, duration, keyframes, hasVideo).end
      : null;
  const clipStartChanged =
    clipSnapStart !== null && selectionStart !== null && Math.abs(clipSnapStart - selectionStart) > 0.0005;
  const removalEndChanged =
    removalSnapEnd !== null && selectionEnd !== null && Math.abs(removalSnapEnd - selectionEnd) > 0.0005;

  const hint = !hasAny
    ? t("selection.hintEmpty")
    : hasPartial
      ? t("selection.hintOnePoint")
      : !validRange
        ? t("selection.hintInvalid")
        : null;

  return (
    <section className="panel selection-card" data-testid="selection-card">
      <div className="panel-header">
        <div className="panel-title-row">
          <h2 className="panel-title">{t("selection.title")}</h2>
          <span className={`duration-chip ${validRange ? "ready" : ""}`} title={t("selection.durationTitle")}>
            <Clock3 size={13} aria-hidden="true" />
            <span dir="ltr">{rangeLength !== null && validRange ? formatTime(rangeLength) : "—"}</span>
          </span>
        </div>
        {hasAny ? (
          <button
            type="button"
            className="icon-button small"
            onClick={onClearSelection}
            aria-label={t("selection.clear")}
            title={t("selection.clear")}
            data-testid="clear-selection"
          >
            <X size={15} />
          </button>
        ) : null}
      </div>

      <div className="time-fields">
        <TimeField
          id="selection-in"
          label={t("selection.in")}
          value={selectionStart}
          duration={duration}
          onChange={(value) => onSelectionChange(value, selectionEnd)}
          invalidMessage={t("selection.invalidTime")}
          testId="in-field"
        />
        <TimeField
          id="selection-out"
          label={t("selection.out")}
          value={selectionEnd}
          duration={duration}
          onChange={(value) => onSelectionChange(selectionStart, value)}
          invalidMessage={t("selection.invalidTime")}
          testId="out-field"
        />
      </div>

      <div className="selection-status" aria-live="polite">
        {hint ? <span className="selection-hint">{hint}</span> : null}
        {!hint && (clipStartChanged || removalEndChanged) ? (
          <span className="selection-snap" data-testid="selection-snap-preview">
            {clipStartChanged && clipSnapStart !== null ? (
              <span>
                {t("selection.snapClipStart")}{" "}
                <span dir="ltr">{formatTime(clipSnapStart)}</span>
              </span>
            ) : null}
            {clipStartChanged && removalEndChanged ? <span aria-hidden="true"> · </span> : null}
            {removalEndChanged && removalSnapEnd !== null ? (
              <span>
                {t("selection.snapRemovalEnd")}{" "}
                <span dir="ltr">{formatTime(removalSnapEnd)}</span>
              </span>
            ) : null}
          </span>
        ) : null}
      </div>

      <div className="selection-point-actions">
        <button type="button" className="subtle-button" onClick={onSetIn} data-testid="set-in">
          <ArrowLeftToLine size={15} aria-hidden="true" />
          <span>{t("selection.setIn")}</span>
        </button>
        <button type="button" className="subtle-button" onClick={onSetOut} data-testid="set-out">
          <ArrowRightToLine size={15} aria-hidden="true" />
          <span>{t("selection.setOut")}</span>
        </button>
      </div>

      <div className="text-field">
        <label htmlFor={nameId}>{t("selection.nameLabel")}</label>
        <input
          id={nameId}
          type="text"
          value={clipName}
          onChange={(event) => onClipNameChange(event.target.value)}
          placeholder={t("selection.namePlaceholder")}
          maxLength={80}
          autoComplete="off"
          spellCheck={false}
          dir="auto"
          data-testid="clip-name"
        />
      </div>

      <div className="selection-actions">
        <button
          type="button"
          className="primary-button compact"
          onClick={onAddClip}
          disabled={!validRange}
          data-testid="add-clip"
        >
          <Plus size={16} aria-hidden="true" />
          <span>{t("selection.saveClip")}</span>
        </button>
        <button
          type="button"
          className="danger-outline-button compact"
          onClick={onAddRemoval}
          disabled={!validRange}
          data-testid="add-removal"
        >
          <Scissors size={15} aria-hidden="true" />
          <span>{t("selection.markRemoval")}</span>
        </button>
      </div>

      <div className="selection-note">
        <Info size={14} aria-hidden="true" />
        <span>{hasVideo ? t("selection.hintVideoLossless") : t("selection.hintAudioLossless")}</span>
      </div>
    </section>
  );
}
