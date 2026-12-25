import {
  Clock3,
  Film,
  FolderOpen,
  LoaderCircle,
  Music2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  StepBack,
  StepForward,
  TriangleAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CSSProperties } from "react";
import type { MediaInfo } from "../../shared/types";
import { formatBytes, formatTime } from "../../shared/time";
import type { MediaPlayerController } from "../hooks/useMediaPlayer";
import { useI18n } from "../i18n";

interface MediaPreviewProps {
  media: MediaInfo;
  player: MediaPlayerController;
  onOpenMedia: () => void;
  canPlayFromIn: boolean;
  onPlayFromIn: () => void;
  canStepFrame: boolean;
  onStepFrame: (direction: -1 | 1) => void;
  loopSelection: boolean;
  canLoopSelection: boolean;
  onToggleLoopSelection: () => void;
}

const AUDIO_BARS = [28, 46, 62, 38, 74, 52, 88, 60, 42, 72, 50, 84, 56, 36, 66, 48, 78, 44, 58, 34, 70, 50, 40, 60];

function AudioStageArt({ media, playing }: { media: MediaInfo; playing: boolean }) {
  const { t } = useI18n();
  return (
    <div className={`audio-stage-art ${playing ? "is-playing" : ""}`} aria-hidden="true">
      <div className="audio-glow audio-glow-a" />
      <div className="audio-glow audio-glow-b" />
      <div className="audio-art-copy">
        <span className="audio-art-label">{t("preview.audioLabel")}</span>
        <span className="audio-art-title" dir="auto">{media.fileName}</span>
        <span className="audio-art-meta" dir="ltr">
          {media.extension.slice(1).toUpperCase()} · {formatTime(media.duration)}
        </span>
      </div>
      <div className="audio-disc-wrap">
        <div className="audio-ring audio-ring-one" />
        <div className="audio-ring audio-ring-two" />
        <div className="audio-disc">
          <Music2 size={46} />
        </div>
      </div>
      <div className="audio-bars">
        {AUDIO_BARS.map((height, index) => (
          <span key={index} style={{ height: `${height}%`, animationDelay: `${index * 0.06}s` }} />
        ))}
      </div>
    </div>
  );
}

export function MediaPreview({
  media,
  player,
  onOpenMedia,
  canPlayFromIn,
  onPlayFromIn,
  canStepFrame,
  onStepFrame,
  loopSelection,
  canLoopSelection,
  onToggleLoopSelection,
}: MediaPreviewProps) {
  const { t } = useI18n();
  const {
    mediaRef,
    previewSource,
    previewStatus,
    previewProgress,
    previewErrorCode,
    playhead,
    isPlaying,
    volume,
    muted,
    playbackRate,
    togglePlay,
    skipBy,
    setVolume,
    toggleMute,
    cycleRate,
    handleLoadedMetadata,
    handleCanPlay,
    handlePlay,
    handlePause,
    handleEnded,
    handleError,
    retryPreview,
  } = player;
  const ready = previewStatus === "ready";
  const isVideo = media.kind === "video";
  const formatLabel = media.extension.replace(".", "").toUpperCase();

  return (
    <section className="preview-card" data-testid="preview-card">
      <div className="media-bar">
        <span className={`file-type-icon ${isVideo ? "video" : "audio"}`} aria-hidden="true">
          {isVideo ? <Film size={18} /> : <Music2 size={18} />}
        </span>
        <div className="media-bar-copy">
          <span className="media-file-name" title={media.fileName} dir="auto">{media.fileName}</span>
          <div className="media-meta-row" dir="ltr">
            <span className="meta-chip strong">{formatLabel}</span>
            {media.video?.width && media.video.height ? (
              <span className="meta-chip">{media.video.width}×{media.video.height}</span>
            ) : null}
            <span className="meta-chip">
              <Clock3 size={12} aria-hidden="true" />
              {formatTime(media.duration)}
            </span>
            <span className="meta-chip">{formatBytes(media.size)}</span>
          </div>
        </div>
        <button
          type="button"
          className="secondary-button compact"
          onClick={onOpenMedia}
          title={t("preview.openAria")}
          aria-label={t("preview.openAria")}
          data-testid="open-another"
        >
          <FolderOpen size={16} aria-hidden="true" />
          <span>{t("preview.open")}</span>
        </button>
      </div>

      <div
        className={`stage ${isVideo ? "stage-video-shell" : "stage-audio-shell"}`}
        aria-busy={previewStatus === "loading"}
      >
        <video
          ref={mediaRef}
          className={`stage-video ${isVideo ? "" : "is-audio-only"}`}
          src={previewSource?.url}
          playsInline
          preload="auto"
          onClick={isVideo && ready ? togglePlay : undefined}
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={handleCanPlay}
          onPlay={handlePlay}
          onPause={handlePause}
          onEnded={handleEnded}
          onError={handleError}
          aria-label={isVideo ? t("preview.videoPlayer") : undefined}
          aria-hidden={isVideo ? undefined : true}
          tabIndex={-1}
          data-testid="media-element"
        />

        {!isVideo ? <AudioStageArt media={media} playing={isPlaying} /> : null}

        {previewSource?.isProxy && ready ? (
          <span className="stage-badge" title={t("preview.proxyBadgeTitle")}>
            {t("preview.proxyBadge")}
          </span>
        ) : null}

        {previewStatus === "loading" ? (
          <div className="stage-overlay" role="status" aria-live="polite">
            <div className="stage-spinner" aria-hidden="true">
              <LoaderCircle size={24} className="spin" />
            </div>
            <div className="stage-overlay-copy">
              <strong>{t("preview.loading")}</strong>
              <span>{t("preview.loadingDetail")}</span>
            </div>
            {previewProgress > 0 ? (
              <div className="stage-progress" aria-hidden="true">
                <span style={{ width: `${Math.min(Math.max(previewProgress, 0), 100)}%` }} />
              </div>
            ) : null}
          </div>
        ) : null}

        {previewStatus === "error" ? (
          <div className="stage-overlay stage-overlay-error" role="alert">
            <div className="stage-spinner error" aria-hidden="true">
              <TriangleAlert size={22} />
            </div>
            <div className="stage-overlay-copy">
              <strong>{t("preview.failedTitle")}</strong>
              <span>{t("preview.failedBody")}</span>
              {previewErrorCode && previewErrorCode !== "previewFailed" ? (
                <span className="stage-error-code">{t(`errors.${previewErrorCode}`)}</span>
              ) : null}
            </div>
            <button type="button" className="secondary-button compact" onClick={retryPreview}>
              <RotateCw size={15} aria-hidden="true" />
              <span>{t("preview.retry")}</span>
            </button>
          </div>
        ) : null}
      </div>

      <div className="transport" dir="ltr">
        <div className="transport-primary">
          {canStepFrame ? (
            <button
              type="button"
              className="transport-icon-button transport-step"
              onClick={() => onStepFrame(-1)}
              disabled={!ready}
              aria-label={t("transport.previousFrame")}
              title={t("transport.previousFrame")}
              data-testid="frame-step-back"
            >
              <StepBack size={16} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            className="transport-skip"
            onClick={() => skipBy(-5)}
            disabled={!ready}
            aria-label={t("transport.back5")}
            title={t("transport.back5")}
          >
            <RotateCcw size={17} aria-hidden="true" />
            <span>5</span>
          </button>
          <button
            type="button"
            className="play-button"
            onClick={togglePlay}
            disabled={!ready}
            aria-label={isPlaying ? t("transport.pause") : t("transport.play")}
            title={isPlaying ? t("transport.pause") : t("transport.play")}
            data-testid="play-toggle"
          >
            {isPlaying ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
          </button>
          <button
            type="button"
            className="transport-skip"
            onClick={() => skipBy(5)}
            disabled={!ready}
            aria-label={t("transport.forward5")}
            title={t("transport.forward5")}
          >
            <RotateCw size={17} aria-hidden="true" />
            <span>5</span>
          </button>
          {canStepFrame ? (
            <button
              type="button"
              className="transport-icon-button transport-step"
              onClick={() => onStepFrame(1)}
              disabled={!ready}
              aria-label={t("transport.nextFrame")}
              title={t("transport.nextFrame")}
              data-testid="frame-step-forward"
            >
              <StepForward size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className="transport-time" aria-label={t("transport.timeLabel")}>
          <span className="time-current">{formatTime(playhead)}</span>
          <span className="time-slash">/</span>
          <span className="time-total">{formatTime(media.duration)}</span>
        </div>

        <div className="transport-options">
          <button
            type="button"
            className="transport-icon-button"
            onClick={onPlayFromIn}
            disabled={!ready || !canPlayFromIn}
            aria-label={t("transport.playFromIn")}
            title={t("transport.playFromIn")}
            data-testid="play-from-in"
          >
            <SkipBack size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`transport-icon-button ${loopSelection ? "is-active" : ""}`}
            onClick={onToggleLoopSelection}
            disabled={!ready || !canLoopSelection}
            aria-label={t("transport.loopSelection")}
            aria-pressed={loopSelection}
            title={t("transport.loopSelection")}
            data-testid="loop-selection"
          >
            <Repeat size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="speed-button"
            onClick={cycleRate}
            aria-label={t("transport.speed")}
            title={t("transport.speed")}
          >
            {playbackRate}×
          </button>
          <button
            type="button"
            className="transport-icon-button"
            onClick={toggleMute}
            aria-label={muted ? t("transport.unmute") : t("transport.mute")}
            title={muted ? t("transport.unmute") : t("transport.mute")}
          >
            {muted || volume === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
          </button>
          <input
            className="volume-slider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            aria-label={t("transport.volume")}
            style={{ "--volume": `${(muted ? 0 : volume) * 100}%` } as CSSProperties}
          />
        </div>
      </div>
    </section>
  );
}
