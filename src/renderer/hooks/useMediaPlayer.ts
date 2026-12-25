import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaInfo } from "../../shared/types";
import { toUiError } from "../errors";

export type PreviewStatus = "idle" | "loading" | "ready" | "error";

interface PreviewSource {
  url: string;
  isProxy: boolean;
}

interface PreviewProgressEvent {
  mediaId: string;
  percent: number;
}

export function useMediaPlayer(
  media: MediaInfo | null,
  stopAtEnd: number | null = null,
  loopRange: { start: number; end: number } | null = null,
) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const mediaIdRef = useRef<string | null>(null);
  const playheadRef = useRef(0);
  const previewRef = useRef<PreviewSource | null>(null);
  const proxyRequestedForRef = useRef<string | null>(null);
  const mountIdRef = useRef(0);
  const stopAtEndRef = useRef<number | null>(stopAtEnd);
  const stopArmedRef = useRef(false);
  const loopRangeRef = useRef<{ start: number; end: number } | null>(loopRange);
  stopAtEndRef.current = stopAtEnd;
  loopRangeRef.current = loopRange;

  const [playhead, setPlayheadState] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [previewSource, setPreviewSourceState] = useState<PreviewSource | null>(null);
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>("idle");
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewErrorCode, setPreviewErrorCode] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(1);
  const [muted, setMutedState] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  const setPreviewSource = useCallback((source: PreviewSource | null) => {
    previewRef.current = source;
    setPreviewSourceState(source);
  }, []);

  const updatePlayhead = useCallback(
    (time: number, seekElement = false) => {
      const duration = media?.duration ?? 0;
      const clamped = Math.min(Math.max(Number.isFinite(time) ? time : 0, 0), duration);
      playheadRef.current = clamped;
      setPlayheadState(clamped);
      if (seekElement) {
        const element = mediaRef.current;
        if (element && element.readyState > 0) {
          try {
            element.currentTime = Math.min(clamped, Number.isFinite(element.duration) ? element.duration : clamped);
          } catch {
            // The element may not be seekable yet; loadedmetadata applies the pending position.
          }
        }
      }
    },
    [media?.duration],
  );

  const requestProxy = useCallback(
    async (force = false) => {
      if (!media) return;
      if (!force && proxyRequestedForRef.current === media.id) return;
      proxyRequestedForRef.current = media.id;
      setPreviewStatus("loading");
      setPreviewProgress(0);
      setPreviewErrorCode(null);
      setIsPlaying(false);
      const element = mediaRef.current;
      if (element) element.pause();
      try {
        const result = await window.parebyte.preparePreview(media.id);
        if (mediaIdRef.current !== media.id) return;
        setPreviewSource({ url: result.url, isProxy: true });
      } catch (error) {
        if (mediaIdRef.current !== media.id) return;
        const uiError = toUiError(error);
        if (uiError.code === "mediaNotOpen") return;
        setPreviewStatus("error");
        setPreviewErrorCode(uiError.code === "previewFailed" ? "previewFailed" : uiError.code);
      }
    },
    [media, setPreviewSource],
  );

  // Reset when a different file is opened.
  useEffect(() => {
    mountIdRef.current += 1;
    mediaIdRef.current = media?.id ?? null;
    proxyRequestedForRef.current = null;
    playheadRef.current = 0;
    stopArmedRef.current = false;
    setPlayheadState(0);
    setIsPlaying(false);
    setPreviewProgress(0);
    setPreviewErrorCode(null);
    const element = mediaRef.current;
    if (element) element.pause();
    if (!media) {
      setPreviewSource(null);
      setPreviewStatus("idle");
      return;
    }
    if (media.needsProxy) {
      setPreviewSource(null);
      setPreviewStatus("loading");
      void requestProxy();
    } else {
      setPreviewSource({ url: media.previewUrl, isProxy: false });
      setPreviewStatus("loading");
    }
  }, [media?.id, media?.needsProxy, media?.previewUrl, requestProxy, setPreviewSource]);

  useEffect(() => {
    const unsubscribe = window.parebyte.onPreviewProgress((event: PreviewProgressEvent) => {
      if (event.mediaId === mediaIdRef.current) setPreviewProgress(event.percent);
    });
    return unsubscribe;
  }, []);

  // Arm the selection-end stop for the current playback position. The armed
  // state is recalculated when playback or the selected range changes.
  useEffect(() => {
    if (!isPlaying) {
      stopArmedRef.current = false;
      return;
    }
    const stopAt = stopAtEndRef.current;
    stopArmedRef.current = stopAt !== null && playheadRef.current < stopAt;
  }, [isPlaying, stopAtEnd]);

  // Keep the media element synchronized with playback state.
  useEffect(() => {
    if (!isPlaying) return;
    let frame = 0;
    const tick = () => {
      const element = mediaRef.current;
      const duration = media?.duration ?? 0;
      if (element) {
        const current = Math.min(element.currentTime, duration);
        if (Number.isFinite(current)) {
          const loop = loopRangeRef.current;
          if (loop && current >= loop.end) {
            const loopStart = Math.min(Math.max(loop.start, 0), duration);
            try {
              element.currentTime = loopStart;
            } catch {
              // Keep the reported position in sync even if the seek is rejected.
            }
            playheadRef.current = loopStart;
            setPlayheadState(loopStart);
            if (element.paused) {
              void element.play().catch(() => {
                stopArmedRef.current = false;
                setIsPlaying(false);
              });
            }
            frame = requestAnimationFrame(tick);
            return;
          }
          const stopAt = stopAtEndRef.current;
          if (stopArmedRef.current && stopAt !== null && current >= stopAt) {
            const stopTime = Math.min(Math.max(stopAt, 0), duration);
            stopArmedRef.current = false;
            element.pause();
            try {
              element.currentTime = stopTime;
            } catch {
              // Keep the reported position in sync even if the seek is rejected.
            }
            playheadRef.current = stopTime;
            setPlayheadState(stopTime);
            setIsPlaying(false);
            return;
          }
          playheadRef.current = current;
          setPlayheadState(current);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [isPlaying, media?.duration]);

  useEffect(() => {
    const element = mediaRef.current;
    if (element) element.volume = volume;
  }, [volume, previewSource?.url]);

  useEffect(() => {
    const element = mediaRef.current;
    if (element) element.muted = muted;
  }, [muted, previewSource?.url]);

  useEffect(() => {
    const element = mediaRef.current;
    if (element) element.playbackRate = playbackRate;
  }, [playbackRate, previewSource?.url]);

  const seekTo = useCallback(
    (time: number) => {
      updatePlayhead(time, true);
    },
    [updatePlayhead],
  );

  const play = useCallback(() => {
    const element = mediaRef.current;
    if (!element || !media) return;
    if (playheadRef.current >= media.duration - 0.02) {
      updatePlayhead(0, true);
    }
    void element.play().catch(() => {
      setIsPlaying(false);
    });
  }, [media, updatePlayhead]);

  const pause = useCallback(() => {
    mediaRef.current?.pause();
  }, []);

  const togglePlay = useCallback(() => {
    if (isPlaying) pause();
    else play();
  }, [isPlaying, pause, play]);

  const skipBy = useCallback(
    (delta: number) => {
      seekTo(playheadRef.current + delta);
    },
    [seekTo],
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.min(Math.max(value, 0), 1);
    setVolumeState(clamped);
    if (clamped > 0) setMutedState(false);
  }, []);

  const toggleMute = useCallback(() => setMutedState((current) => !current), []);
  const cycleRate = useCallback(() => {
    const rates = [1, 1.25, 1.5, 2];
    setPlaybackRate((current) => rates[(rates.indexOf(current) + 1) % rates.length] ?? 1);
  }, []);

  const handleLoadedMetadata = useCallback(() => {
    const element = mediaRef.current;
    if (!element) return;
    const target = Math.min(
      playheadRef.current,
      Number.isFinite(element.duration) ? element.duration : playheadRef.current,
    );
    try {
      if (target > 0) element.currentTime = target;
    } catch {
      // Seeking is best-effort if the browser rejects the initial seek.
    }
    setPreviewStatus("ready");
    setPreviewErrorCode(null);
  }, []);

  const handleCanPlay = useCallback(() => {
    if (previewStatus === "loading") setPreviewStatus("ready");
  }, [previewStatus]);

  const handlePlay = useCallback(() => {
    const stopAt = stopAtEndRef.current;
    stopArmedRef.current = stopAt !== null && playheadRef.current < stopAt;
    setIsPlaying(true);
  }, []);
  const handlePause = useCallback(() => {
    stopArmedRef.current = false;
    setIsPlaying(false);
  }, []);
  const handleEnded = useCallback(() => {
    const element = mediaRef.current;
    const loop = loopRangeRef.current;
    if (element && loop) {
      const loopStart = Math.min(Math.max(loop.start, 0), media?.duration ?? loop.start);
      try {
        element.currentTime = loopStart;
      } catch {
        // Fall through to the ended state when the browser rejects the seek.
      }
      playheadRef.current = loopStart;
      setPlayheadState(loopStart);
      void element.play().catch(() => {
        stopArmedRef.current = false;
        setIsPlaying(false);
      });
      return;
    }
    stopArmedRef.current = false;
    setIsPlaying(false);
    const duration = media?.duration ?? 0;
    playheadRef.current = duration;
    setPlayheadState(duration);
  }, [media?.duration]);

  const handleError = useCallback(() => {
    if (!media) return;
    const current = previewRef.current;
    if (!current) return;
    if (current.isProxy) {
      stopArmedRef.current = false;
      setPreviewStatus("error");
      setPreviewErrorCode("previewFailed");
      setIsPlaying(false);
      return;
    }
    if (proxyRequestedForRef.current !== media.id) {
      void requestProxy();
    }
  }, [media, requestProxy]);

  const retryPreview = useCallback(() => {
    void requestProxy(true);
  }, [requestProxy]);

  return {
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
    play,
    pause,
    togglePlay,
    seekTo,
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
  };
}

export type MediaPlayerController = ReturnType<typeof useMediaPlayer>;
