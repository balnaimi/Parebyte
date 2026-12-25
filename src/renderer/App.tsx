import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Upload } from "lucide-react";
import type {
  AppInfo,
  ClipSegment,
  LocaleBundle,
  LocaleMeta,
  MediaInfo,
  RemovalSegment,
  SavedSession,
  Settings,
  ThemeName,
  UpdateState,
  WaveformData,
} from "../shared/types";
import { MIN_SEGMENT_DURATION, effectiveClipRange, effectiveRemovalRange, mergeRemovalSegments, computeKeptParts, mergeRanges } from "../shared/segments";
import { BrandMark } from "./components/BrandMark";
import { ConfirmDialog } from "./components/ConfirmDialog";
import { EmptyState } from "./components/EmptyState";
import { ExportFooter } from "./components/ExportFooter";
import { ExportModal } from "./components/ExportModal";
import { Header } from "./components/Header";
import { GuideModal } from "./components/GuideModal";
import { MediaPreview } from "./components/MediaPreview";
import { RangeTabs, type RangeTab } from "./components/RangeTabs";
import { SelectionCard } from "./components/SelectionCard";
import { Timeline } from "./components/Timeline";
import { Toasts } from "./components/Toasts";
import { UpdateBanner } from "./components/UpdateBanner";
import { toUiError, shortenDetail } from "./errors";
import { useMediaPlayer } from "./hooks/useMediaPlayer";
import { useToasts } from "./hooks/useToasts";
import { useWorkspaceHistory, type WorkspaceSnapshot } from "./hooks/useWorkspaceHistory";
import { I18nProvider, useI18n } from "./i18n";

interface BootData {
  settings: Settings;
  locales: LocaleMeta[];
  bundle: LocaleBundle;
  fallbackBundle: LocaleBundle;
  appInfo: AppInfo;
  savedSession: SavedSession | null;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

function BootScreen({ error }: { error?: string }) {
  return (
    <div className="boot-screen">
      <BrandMark size={46} />
      {error ? (
        <div className="boot-error">
          <strong>Parebyte could not start</strong>
          <span>{error}</span>
        </div>
      ) : (
        <LoaderCircle size={22} className="spin" aria-hidden="true" />
      )}
    </div>
  );
}

function nextClipName(clips: ClipSegment[]): string {
  const existing = new Set(clips.map((clip) => clip.name.trim().toLowerCase()));
  for (let index = 1; index <= 9999; index += 1) {
    const candidate = `clip-${String(index).padStart(2, "0")}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `clip-${Date.now()}`;
}

function AppContent({
  boot,
  onChangeLocale,
}: {
  boot: BootData;
  onChangeLocale: (code: string) => Promise<void>;
}) {
  const { t, meta } = useI18n();
  const [theme, setTheme] = useState<ThemeName>(boot.settings.theme);
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [waveformLoading, setWaveformLoading] = useState(false);
  const [waveformError, setWaveformError] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ start: number | null; end: number | null }>({
    start: null,
    end: null,
  });
  const [stopAtSelectionEnd, setStopAtSelectionEnd] = useState(boot.settings.stopAtSelectionEnd);
  const [loopSelection, setLoopSelection] = useState(false);
  const [clips, setClips] = useState<ClipSegment[]>([]);
  const [removals, setRemovals] = useState<RemovalSegment[]>([]);
  const [activeTab, setActiveTab] = useState<RangeTab>("clips");
  const [clipName, setClipName] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [updateState, setUpdateState] = useState<UpdateState | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const dropCounterRef = useRef(0);
  const restoreAttemptedRef = useRef(false);
  const sessionSaveTimerRef = useRef<number | null>(null);
  const { toasts, pushToast, dismissToast } = useToasts();
  const loopStart = selection.start;
  const loopEnd = selection.end;
  const loopSelectionValid =
    loopStart !== null && loopEnd !== null && loopEnd - loopStart >= MIN_SEGMENT_DURATION;
  const playbackLoop =
    loopSelection && loopSelectionValid && loopStart !== null && loopEnd !== null
      ? { start: loopStart, end: loopEnd }
      : null;
  const playbackStopAt =
    stopAtSelectionEnd &&
    !playbackLoop &&
    loopStart !== null &&
    loopEnd !== null &&
    loopEnd - loopStart >= MIN_SEGMENT_DURATION
      ? loopEnd
      : null;
  const fps = media?.video?.fps;
  const frameDuration = fps && fps > 0 ? 1 / fps : null;
  const player = useMediaPlayer(media, playbackStopAt, playbackLoop);
  const restoreWorkspace = useCallback((snapshot: WorkspaceSnapshot) => {
    setClips(snapshot.clips);
    setRemovals(snapshot.removals);
    setClipName(snapshot.clipName);
  }, []);
  const history = useWorkspaceHistory({
    mediaId: media?.id ?? null,
    clips,
    removals,
    clipName,
    onRestore: restoreWorkspace,
  });

  const hasItems = clips.length > 0 || removals.length > 0;
  const hasModal = guideOpen || exportOpen || Boolean(confirm);
  const updateChecking = updateState?.status === "checking";
  const updateDownloadActive =
    updateState?.download.status === "downloading" || updateState?.download.status === "verifying";
  const updateBusy = updateChecking || updateDownloadActive;
  const updateBannerState =
    updateState?.release && updateState.release.version !== dismissedUpdateVersion ? updateState : null;

  const pushError = useCallback(
    (error: unknown) => {
      const uiError = toUiError(error);
      if (uiError.code === "canceled") return;
      const key = `errors.${uiError.code}`;
      const translated = t(key);
      const message = translated === key ? t("errors.unknown") : translated;
      const detail = shortenDetail(uiError.detail || (uiError.code === "unknown" ? uiError.message : undefined));
      pushToast("error", message, detail);
    },
    [pushToast, t],
  );
  const pushErrorRef = useRef(pushError);
  pushErrorRef.current = pushError;
  const sessionRestoredMessageRef = useRef(t("toast.sessionRestored"));
  sessionRestoredMessageRef.current = t("toast.sessionRestored");

  const activateMedia = useCallback((info: MediaInfo, savedSession: SavedSession | null = null) => {
    setMedia(info);
    setWaveform(null);
    setWaveformLoading(info.hasAudio);
    setWaveformError(null);
    if (savedSession) {
      setSelection({ start: savedSession.selectionStart, end: savedSession.selectionEnd });
      setClips(savedSession.clips);
      setRemovals(savedSession.removals);
      setActiveTab(savedSession.activeTab);
      setClipName(savedSession.clipName);
    } else {
      setSelection({ start: null, end: null });
      setClips([]);
      setRemovals([]);
      setActiveTab("clips");
      setClipName("");
    }
    setLoopSelection(false);
    setGuideOpen(false);
    setExportOpen(false);
    setConfirm(null);
  }, []);

  const chooseAndOpen = useCallback(async () => {
    setMediaLoading(true);
    try {
      const info = await window.parebyte.chooseMedia({
        title: t("dialog.openMediaTitle"),
        mediaFiles: t("dialog.mediaFiles"),
      });
      if (info) activateMedia(info);
    } catch (error) {
      pushError(error);
    } finally {
      setMediaLoading(false);
    }
  }, [activateMedia, pushError, t]);

  const openPath = useCallback(
    async (filePath: string) => {
      setMediaLoading(true);
      try {
        const info = await window.parebyte.openMedia(filePath);
        activateMedia(info);
      } catch (error) {
        pushError(error);
      } finally {
        setMediaLoading(false);
      }
    },
    [activateMedia, pushError],
  );

  useEffect(() => {
    if (restoreAttemptedRef.current) return;
    restoreAttemptedRef.current = true;
    const saved = boot.savedSession;
    if (!saved || (saved.clips.length === 0 && saved.removals.length === 0)) return;
    let cancelled = false;
    setMediaLoading(true);
    void window.parebyte
      .openMedia(saved.mediaPath)
      .then((info) => {
        if (cancelled) return;
        activateMedia(info, saved);
        pushToast("info", sessionRestoredMessageRef.current);
      })
      .catch((error) => {
        if (!cancelled) pushErrorRef.current(error);
      })
      .finally(() => {
        if (!cancelled) setMediaLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activateMedia, boot.savedSession, pushToast]);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.parebyte.onUpdateState((state) => {
      if (active) setUpdateState(state);
    });
    void window.parebyte
      .getUpdateState()
      .then((state) => {
        if (active) setUpdateState(state);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!media) return;
    const snapshot = {
      mediaPath: media.sourcePath,
      clips,
      removals,
      selectionStart: selection.start,
      selectionEnd: selection.end,
      activeTab,
      clipName,
    };
    const flushBeforeClose = () => window.parebyte.saveSessionSync(snapshot);
    window.addEventListener("beforeunload", flushBeforeClose);
    if (sessionSaveTimerRef.current !== null) {
      window.clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = null;
    }
    sessionSaveTimerRef.current = window.setTimeout(() => {
      sessionSaveTimerRef.current = null;
      void window.parebyte.saveSession(snapshot).catch(() => undefined);
    }, 200);
    return () => {
      window.removeEventListener("beforeunload", flushBeforeClose);
      if (sessionSaveTimerRef.current !== null) {
        window.clearTimeout(sessionSaveTimerRef.current);
        sessionSaveTimerRef.current = null;
      }
    };
  }, [media, clips, removals, selection, activeTab, clipName]);

  useEffect(() => {
    if (loopSelection && !loopSelectionValid) setLoopSelection(false);
  }, [loopSelection, loopSelectionValid]);

  const requestOpenAction = useCallback(
    (action: () => void | Promise<void>) => {
      if (mediaLoading || hasModal) return;
      if (hasItems) {
        setConfirm({
          title: t("confirm.replaceTitle"),
          message: t("confirm.replaceMessage"),
          confirmLabel: t("confirm.replaceAction"),
          cancelLabel: t("common.cancel"),
          destructive: true,
          onConfirm: action,
        });
        return;
      }
      void action();
    },
    [hasItems, hasModal, mediaLoading, t],
  );

  const requestOpenMedia = useCallback(() => {
    requestOpenAction(chooseAndOpen);
  }, [chooseAndOpen, requestOpenAction]);

  const requestOpenPath = useCallback(
    (filePath: string) => {
      requestOpenAction(() => openPath(filePath));
    },
    [openPath, requestOpenAction],
  );

  useEffect(() => {
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.direction;
  }, [meta.code, meta.direction]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    document.title = media ? `${media.fileName} - ${t("app.name")}` : t("app.windowTitle");
  }, [media, t]);

  useEffect(() => {
    const current = media;
    if (!current) return;
    if (!current.hasAudio) {
      setWaveform(null);
      setWaveformLoading(false);
      setWaveformError(null);
      return;
    }
    let cancelled = false;
    setWaveform(null);
    setWaveformLoading(true);
    setWaveformError(null);
    window.parebyte
      .getWaveform(current.id)
      .then((data) => {
        if (cancelled) return;
        setWaveform(data);
        setWaveformLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        const uiError = toUiError(error);
        if (uiError.code === "canceled") return;
        setWaveformLoading(false);
        setWaveformError(uiError.code);
      });
    return () => {
      cancelled = true;
    };
  }, [media?.id]);

  const setInAtPlayhead = useCallback(() => {
    if (!media) return;
    const time = Math.round(player.playhead * 1000) / 1000;
    setSelection((current) => {
      const end = current.end;
      if (end !== null && end - time < MIN_SEGMENT_DURATION) {
        return { start: time, end: null };
      }
      return { start: time, end };
    });
  }, [media, player.playhead]);

  const setOutAtPlayhead = useCallback(() => {
    if (!media) return;
    const time = Math.round(player.playhead * 1000) / 1000;
    setSelection((current) => {
      const start = current.start;
      if (start !== null && time - start < MIN_SEGMENT_DURATION) {
        return { start: null, end: time };
      }
      return { start, end: time };
    });
  }, [media, player.playhead]);

  const handleAddClip = useCallback(() => {
    if (!media || selection.start === null || selection.end === null) return;
    if (selection.end - selection.start < MIN_SEGMENT_DURATION) return;
    const effective = effectiveClipRange(
      { start: selection.start, end: selection.end },
      media.duration,
      media.keyframes,
      media.hasVideo,
    );
    if (effective.end - effective.start < MIN_SEGMENT_DURATION) {
      pushToast("error", t("toast.rangeTooShort"));
      return;
    }
    const name = clipName.trim() || nextClipName(clips);
    const nextClip: ClipSegment = {
      id: crypto.randomUUID(),
      name,
      start: effective.start,
      end: effective.end,
    };
    setClips((current) =>
      [...current, nextClip].sort((a, b) => a.start - b.start || a.end - b.end),
    );
    setActiveTab("clips");
    setSelection({ start: null, end: null });
    setClipName("");
  }, [clipName, clips, media, pushToast, selection.end, selection.start, t]);

  const handleAddRemoval = useCallback(() => {
    if (!media || selection.start === null || selection.end === null) return;
    if (selection.end - selection.start < MIN_SEGMENT_DURATION) return;
    const effective = effectiveRemovalRange(
      { start: selection.start, end: selection.end },
      media.duration,
      media.keyframes,
      media.hasVideo,
    );
    if (effective.end - effective.start < MIN_SEGMENT_DURATION) {
      pushToast("error", t("toast.rangeTooShort"));
      return;
    }
    const merged = mergeRanges(
      [...removals, { start: effective.start, end: effective.end }],
      true,
    );
    const kept = computeKeptParts(media.duration, merged);
    if (kept.length === 0) {
      pushToast("error", t("toast.removalCoversAll"));
      return;
    }
    setRemovals(mergeRemovalSegments([...removals, { id: "pending", start: effective.start, end: effective.end }], () => crypto.randomUUID()));
    setActiveTab("removals");
    setSelection({ start: null, end: null });
  }, [media, pushToast, removals, selection.end, selection.start, t]);

  const previewRange = useCallback(
    (start: number, end: number) => {
      player.pause();
      setSelection({ start, end });
      player.seekTo(start);
    },
    [player],
  );

  const handleSelectionChange = useCallback((start: number | null, end: number | null) => {
    setSelection({ start, end });
  }, []);

  const playFromSelectionStart = useCallback(() => {
    if (!media || selection.start === null) return;
    player.seekTo(selection.start);
    player.play();
  }, [media, player, selection.start]);

  const toggleLoopSelection = useCallback(() => {
    if (!loopSelectionValid) return;
    setLoopSelection((current) => !current);
  }, [loopSelectionValid]);

  const stepFrame = useCallback(
    (direction: -1 | 1) => {
      if (frameDuration === null) return;
      player.pause();
      player.skipBy(direction * frameDuration);
    },
    [frameDuration, player],
  );

  const toggleTheme = useCallback(() => {
    const next: ThemeName = theme === "dark" ? "light" : "dark";
    setTheme(next);
    void window.parebyte.saveSettings({ theme: next }).catch((error) => {
      pushError(error);
    });
  }, [pushError, theme]);

  const toggleStopAtSelectionEnd = useCallback(() => {
    const next = !stopAtSelectionEnd;
    setStopAtSelectionEnd(next);
    void window.parebyte.saveSettings({ stopAtSelectionEnd: next }).catch((error) => {
      pushError(error);
    });
  }, [pushError, stopAtSelectionEnd]);

  const handleSelectLocale = useCallback(
    async (code: string) => {
      try {
        await onChangeLocale(code);
      } catch (error) {
        pushError(error);
      }
    },
    [onChangeLocale, pushError],
  );

  const localizedUpdateError = useCallback(
    (code: string | null, fallbackKey: string) => {
      const key = `errors.${code ?? ""}`;
      const message = t(key);
      return message === key ? t(fallbackKey) : message;
    },
    [t],
  );

  const checkUpdates = useCallback(async () => {
    try {
      const result = await window.parebyte.checkForUpdates();
      setUpdateState(result);
      if (result.status === "available") {
        setDismissedUpdateVersion(null);
      } else if (result.status === "up-to-date") {
        pushToast("info", t("updates.upToDate", { version: result.currentVersion }));
      } else if (result.status === "error") {
        pushToast("error", localizedUpdateError(result.errorCode, "errors.updateCheckFailed"));
      }
    } catch (error) {
      pushError(error);
    }
  }, [localizedUpdateError, pushError, pushToast, t]);

  const startUpdateDownload = useCallback(() => {
    void window.parebyte.startUpdateDownload().catch((error) => pushError(error));
  }, [pushError]);

  const cancelUpdateDownload = useCallback(() => {
    void window.parebyte.cancelUpdateDownload().catch((error) => pushError(error));
  }, [pushError]);

  const showUpdateInFolder = useCallback(
    (filePath: string) => {
      void window.parebyte.showInFolder(filePath).catch((error) => pushError(error));
    },
    [pushError],
  );

  const dismissUpdateBanner = useCallback(() => {
    if (updateState?.release) setDismissedUpdateVersion(updateState.release.version);
  }, [updateState?.release]);

  const openExport = useCallback(() => {
    if (!media || !hasItems) return;
    player.pause();
    setExportOpen(true);
  }, [hasItems, media, player]);

  const hotkeysRef = useRef<{
    modalOpen: boolean;
    hasMedia: boolean;
    canPlay: boolean;
    requestOpenMedia: () => void;
    openGuide: () => void;
    togglePlay: () => void;
    setIn: () => void;
    setOut: () => void;
    skipBy: (delta: number) => void;
    stepFrame: (direction: -1 | 1) => void;
    undo: () => void;
    redo: () => void;
  }>({
    modalOpen: false,
    hasMedia: false,
    canPlay: false,
    requestOpenMedia: () => undefined,
    openGuide: () => undefined,
    togglePlay: () => undefined,
    setIn: () => undefined,
    setOut: () => undefined,
    skipBy: () => undefined,
    stepFrame: () => undefined,
    undo: () => undefined,
    redo: () => undefined,
  });
  hotkeysRef.current = {
    modalOpen: hasModal,
    hasMedia: Boolean(media),
    canPlay: Boolean(media) && player.previewStatus === "ready",
    requestOpenMedia,
    openGuide: () => setGuideOpen(true),
    togglePlay: player.togglePlay,
    setIn: setInAtPlayhead,
    setOut: setOutAtPlayhead,
    skipBy: player.skipBy,
    stepFrame,
    undo: history.undo,
    redo: history.redo,
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const hotkeys = hotkeysRef.current;
      if (hotkeys.modalOpen) return;
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName.toLowerCase() ?? "";
      const isEditable =
        tagName === "input" ||
        tagName === "textarea" ||
        tagName === "select" ||
        Boolean(target?.isContentEditable);
      const isInteractive =
        isEditable ||
        Boolean(target?.closest("button, a, summary, [role='button'], [role='tab'], [role='switch']"));
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "o") {
        event.preventDefault();
        if (!event.repeat) hotkeys.requestOpenMedia();
        return;
      }
      if (event.key === "F1" && !event.repeat) {
        event.preventDefault();
        hotkeys.openGuide();
        return;
      }
      if (isEditable) return;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) hotkeys.redo();
        else hotkeys.undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        hotkeys.redo();
        return;
      }
      if (event.key === "?" && !event.repeat) {
        event.preventDefault();
        hotkeys.openGuide();
        return;
      }
      if ((event.code === "Space" || event.key === " ") && !event.repeat) {
        if (isInteractive || !hotkeys.canPlay) return;
        event.preventDefault();
        hotkeys.togglePlay();
        return;
      }
      if (event.key.toLowerCase() === "i" && !event.repeat && hotkeys.hasMedia) {
        event.preventDefault();
        hotkeys.setIn();
        return;
      }
      if (event.key.toLowerCase() === "o" && !event.repeat && hotkeys.hasMedia) {
        event.preventDefault();
        hotkeys.setOut();
        return;
      }
      if (
        event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        (event.key === "ArrowLeft" || event.key === "ArrowRight")
      ) {
        event.preventDefault();
        hotkeys.stepFrame(event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (!hotkeys.hasMedia || event.ctrlKey || event.metaKey || event.altKey) return;
        event.preventDefault();
        const direction = event.key === "ArrowLeft" ? -1 : 1;
        hotkeys.skipBy(direction * (event.shiftKey ? 5 : 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const dropStateRef = useRef({
    blocked: false,
    requestOpenPath: (filePath: string) => {
      void filePath;
    },
  });
  dropStateRef.current = {
    blocked: hasModal || mediaLoading,
    requestOpenPath,
  };

  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (dropStateRef.current.blocked) return;
      dropCounterRef.current += 1;
      setDropActive(true);
    };
    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = dropStateRef.current.blocked ? "none" : "copy";
    };
    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dropCounterRef.current = Math.max(0, dropCounterRef.current - 1);
      if (dropCounterRef.current === 0) setDropActive(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dropCounterRef.current = 0;
      setDropActive(false);
      if (dropStateRef.current.blocked) return;
      const files = event.dataTransfer?.files;
      if (!files || files.length === 0) return;
      const filePath = window.parebyte.getPathForFile(files[0]);
      if (filePath) dropStateRef.current.requestOpenPath(filePath);
    };
    const resetDrop = () => {
      dropCounterRef.current = 0;
      setDropActive(false);
    };
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("blur", resetDrop);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("blur", resetDrop);
    };
  }, []);

  const selectClip = useCallback(
    (clip: ClipSegment) => {
      previewRange(clip.start, clip.end);
    },
    [previewRange],
  );

  const selectRemoval = useCallback(
    (removal: RemovalSegment) => {
      previewRange(removal.start, removal.end);
    },
    [previewRange],
  );

  return (
    <div className="app-shell">
      <Header
        locales={boot.locales}
        theme={theme}
        onSelectLocale={(code) => {
          void handleSelectLocale(code);
        }}
        onToggleTheme={toggleTheme}
        onOpenGuide={() => setGuideOpen(true)}
        onCheckUpdates={() => {
          void checkUpdates();
        }}
        updateAvailable={Boolean(updateState?.release)}
        updateChecking={updateChecking}
        updateBusy={updateBusy}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={history.undo}
        onRedo={history.redo}
      />

      {updateBannerState ? (
        <UpdateBanner
          state={updateBannerState}
          onDownload={startUpdateDownload}
          onCancel={cancelUpdateDownload}
          onDismiss={dismissUpdateBanner}
          onShowInFolder={showUpdateInFolder}
        />
      ) : null}

      {media ? (
        <main className="workspace" data-testid="workspace">
          <section className="editor-column">
            <MediaPreview
              media={media}
              player={player}
              onOpenMedia={requestOpenMedia}
              canPlayFromIn={selection.start !== null}
              onPlayFromIn={playFromSelectionStart}
              canStepFrame={frameDuration !== null}
              onStepFrame={stepFrame}
              loopSelection={loopSelection}
              canLoopSelection={loopSelectionValid}
              onToggleLoopSelection={toggleLoopSelection}
            />
            <Timeline
              key={media.id}
              duration={media.duration}
              peaksMin={waveform?.peaksMin ?? null}
              peaksMax={waveform?.peaksMax ?? null}
              waveformLoading={waveformLoading}
              waveformError={waveformError}
              hasAudio={media.hasAudio}
              hasVideo={media.hasVideo}
              keyframes={media.keyframes}
              playhead={player.playhead}
              selectionStart={selection.start}
              selectionEnd={selection.end}
              clips={clips}
              removals={removals}
              theme={theme}
              onSeek={player.seekTo}
              onScrubStart={player.pause}
              onSelectionChange={handleSelectionChange}
              stopAtSelectionEnd={stopAtSelectionEnd}
              stopAtSelectionEndDisabled={Boolean(playbackLoop)}
              onToggleStopAtSelectionEnd={toggleStopAtSelectionEnd}
            />
          </section>
          <aside className="sidebar">
            <SelectionCard
              duration={media.duration}
              hasVideo={media.hasVideo}
              keyframes={media.keyframes}
              selectionStart={selection.start}
              selectionEnd={selection.end}
              clipName={clipName}
              onClipNameChange={setClipName}
              onSelectionChange={handleSelectionChange}
              onSetIn={setInAtPlayhead}
              onSetOut={setOutAtPlayhead}
              onClearSelection={() => setSelection({ start: null, end: null })}
              onAddClip={handleAddClip}
              onAddRemoval={handleAddRemoval}
            />
            <RangeTabs
              clips={clips}
              removals={removals}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onRenameClip={(id, name) =>
                setClips((current) =>
                  current.map((clip) => (clip.id === id ? { ...clip, name } : clip)),
                )
              }
              onDeleteClip={(id) => setClips((current) => current.filter((clip) => clip.id !== id))}
              onDeleteRemoval={(id) =>
                setRemovals((current) => current.filter((removal) => removal.id !== id))
              }
              onSelectClip={selectClip}
              onSelectRemoval={selectRemoval}
            />
            <ExportFooter ready={hasItems} disabled={mediaLoading} onExport={openExport} />
          </aside>
        </main>
      ) : (
        <main className="empty-main">
          <EmptyState onOpen={requestOpenMedia} onOpenGuide={() => setGuideOpen(true)} busy={mediaLoading} />
        </main>
      )}

      {guideOpen ? <GuideModal appInfo={boot.appInfo} onClose={() => setGuideOpen(false)} /> : null}

      {exportOpen && media ? (
        <ExportModal
          media={media}
          clips={clips}
          removals={removals}
          onClose={() => setExportOpen(false)}
          pushToast={pushToast}
        />
      ) : null}

      {confirm ? (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          cancelLabel={confirm.cancelLabel}
          destructive={confirm.destructive}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const action = confirm.onConfirm;
            setConfirm(null);
            void action();
          }}
        />
      ) : null}

      {dropActive && !hasModal ? (
        <div className="drop-overlay" role="status">
          <div className="drop-card">
            <div className="drop-icon" aria-hidden="true">
              <Upload size={28} />
            </div>
            <strong>{t("drop.title")}</strong>
            <span>{t("drop.detail")}</span>
          </div>
        </div>
      ) : null}

      {mediaLoading ? (
        <div className="loading-overlay" role="status" aria-live="polite">
          <div className="loading-card">
            <LoaderCircle size={26} className="spin" aria-hidden="true" />
            <div>
              <strong>{t("loading.media")}</strong>
              <span>{t("loading.mediaDetail")}</span>
            </div>
          </div>
        </div>
      ) : null}

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  const [boot, setBoot] = useState<BootData | null>(null);
  const [bootError, setBootError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [settings, locales, fallbackBundle, appInfo, savedSession] = await Promise.all([
          window.parebyte.getSettings(),
          window.parebyte.listLocales(),
          window.parebyte.getLocale("en"),
          window.parebyte.getAppInfo(),
          window.parebyte.getSavedSession().catch(() => null),
        ]);
        let bundle = fallbackBundle;
        if (settings.locale !== "en") {
          try {
            bundle = await window.parebyte.getLocale(settings.locale);
          } catch {
            bundle = fallbackBundle;
          }
        }
        if (!cancelled) {
          setBoot({ settings, locales, bundle, fallbackBundle, appInfo, savedSession });
        }
      } catch (error) {
        if (!cancelled) setBootError(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const changeLocale = useCallback(async (code: string) => {
    const bundle = await window.parebyte.getLocale(code);
    const settings = await window.parebyte.saveSettings({ locale: code });
    setBoot((current) =>
      current
        ? {
            ...current,
            bundle,
            settings: { ...current.settings, locale: settings.locale },
          }
        : current,
    );
  }, []);

  if (!boot) return <BootScreen error={bootError} />;

  return (
    <I18nProvider bundle={boot.bundle} fallbackBundle={boot.fallbackBundle}>
      <AppContent boot={boot} onChangeLocale={changeLocale} />
    </I18nProvider>
  );
}
