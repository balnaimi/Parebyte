import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AudioLines, LoaderCircle, Maximize2, Minus, Plus, TriangleAlert } from "lucide-react";
import type { ClipSegment, RemovalSegment, ThemeName } from "../../shared/types";
import { formatRulerTime, formatTime } from "../../shared/time";
import { MIN_SEGMENT_DURATION } from "../../shared/segments";
import { useI18n } from "../i18n";

const CANVAS_HEIGHT = 152;
const RULER_HEIGHT = 28;
const MAX_CONTENT_WIDTH = 500_000;
const MAX_PIXELS_PER_SECOND = 600;
const MAX_ZOOM = 500;
const NICE_STEPS = [
  0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200,
  14400, 28800,
];

interface TimelineProps {
  duration: number;
  peaksMin: Float32Array | null;
  peaksMax: Float32Array | null;
  waveformLoading: boolean;
  waveformError: string | null;
  hasAudio: boolean;
  hasVideo: boolean;
  keyframes: number[];
  playhead: number;
  selectionStart: number | null;
  selectionEnd: number | null;
  clips: ClipSegment[];
  removals: RemovalSegment[];
  theme: ThemeName;
  onSeek: (time: number) => void;
  onScrubStart: () => void;
  onSelectionChange: (start: number | null, end: number | null) => void;
  stopAtSelectionEnd: boolean;
  stopAtSelectionEndDisabled: boolean;
  onToggleStopAtSelectionEnd: () => void;
}

interface ContentDrag {
  pointerId: number;
  startClientX: number;
  startTime: number;
  moved: boolean;
}

interface HandleDrag {
  pointerId: number;
  which: "start" | "end";
  fixed: number;
}

function niceStep(density: number): number {
  if (!(density > 0)) return 1;
  const raw = 92 / density;
  for (const step of NICE_STEPS) {
    if (step >= raw) return step;
  }
  return NICE_STEPS[NICE_STEPS.length - 1];
}

function lowerBound(values: readonly number[], target: number): number {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (values[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

function cssColor(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const value = styles.getPropertyValue(name).trim();
  return value || fallback;
}

export function Timeline({
  duration,
  peaksMin,
  peaksMax,
  waveformLoading,
  waveformError,
  hasAudio,
  hasVideo,
  keyframes,
  playhead,
  selectionStart,
  selectionEnd,
  clips,
  removals,
  theme,
  onSeek,
  onScrubStart,
  onSelectionChange,
  stopAtSelectionEnd,
  stopAtSelectionEndDisabled,
  onToggleStopAtSelectionEnd,
}: TimelineProps) {
  const { t } = useI18n();
  const stopAtEndId = useId();
  const stopAtEndHintId = useId();
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<() => void>(() => undefined);
  const pendingAnchorRef = useRef<{ time: number; offset: number } | null>(null);
  const contentDragRef = useRef<ContentDrag | null>(null);
  const handleDragRef = useRef<HandleDrag | null>(null);
  const rulerDragRef = useRef<number | null>(null);

  const [viewportWidth, setViewportWidth] = useState(0);
  const [zoom, setZoom] = useState(1);

  const safeDuration = Math.max(duration, 0.001);
  const fitDensity = viewportWidth > 0 ? viewportWidth / safeDuration : 0;
  const maxZoom = useMemo(() => {
    if (fitDensity <= 0) return 1;
    const byWidth = MAX_CONTENT_WIDTH / viewportWidth;
    const byDensity = MAX_PIXELS_PER_SECOND / fitDensity;
    return Math.max(1, Math.min(MAX_ZOOM, byWidth, byDensity));
  }, [fitDensity, viewportWidth]);
  const density = viewportWidth > 0 ? (viewportWidth * zoom) / safeDuration : 0;
  const timelineWidth = Math.max(1, viewportWidth * zoom);

  const percent = useCallback(
    (time: number) => Math.min(Math.max(time / safeDuration, 0), 1) * 100,
    [safeDuration],
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setViewportWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setZoom((current) => Math.min(current, maxZoom));
  }, [maxZoom]);

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    if (!anchor) return;
    pendingAnchorRef.current = null;
    const scroll = scrollRef.current;
    if (!scroll) return;
    if (zoom <= 1.0001) {
      scroll.scrollLeft = 0;
      return;
    }
    const nextDensity = (viewportWidth * zoom) / safeDuration;
    const maxScroll = Math.max(0, timelineWidth - viewportWidth);
    scroll.scrollLeft = Math.min(Math.max(anchor.time * nextDensity - anchor.offset, 0), maxScroll);
  }, [zoom, viewportWidth, safeDuration, timelineWidth]);

  const applyZoom = useCallback(
    (requested: number, time: number, offset: number) => {
      if (viewportWidth <= 0 || fitDensity <= 0) return;
      const next = Math.min(Math.max(requested, 1), maxZoom);
      if (Math.abs(next - zoom) < 0.0001) return;
      pendingAnchorRef.current = { time, offset };
      setZoom(next);
    },
    [fitDensity, maxZoom, viewportWidth, zoom],
  );

  const anchorAtPlayhead = useCallback(() => {
    const scroll = scrollRef.current;
    if (!scroll || viewportWidth <= 0 || density <= 0) {
      return { time: playhead, offset: viewportWidth / 2 };
    }
    const screenX = playhead * density - scroll.scrollLeft;
    if (screenX >= 0 && screenX <= viewportWidth) return { time: playhead, offset: screenX };
    return { time: (scroll.scrollLeft + viewportWidth / 2) / density, offset: viewportWidth / 2 };
  }, [density, playhead, viewportWidth]);

  const zoomBy = useCallback(
    (factor: number) => {
      const anchor = anchorAtPlayhead();
      applyZoom(zoom * factor, anchor.time, anchor.offset);
    },
    [anchorAtPlayhead, applyZoom, zoom],
  );

  const zoomToFit = useCallback(() => {
    if (zoom > 1.0001) {
      pendingAnchorRef.current = { time: 0, offset: 0 };
      setZoom(1);
    }
  }, [zoom]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (viewportWidth <= 0 || density <= 0) return;
      const rect = element.getBoundingClientRect();
      const offset = Math.min(Math.max(event.clientX - rect.left, 0), viewportWidth);
      const time = (element.scrollLeft + offset) / density;
      const factor = event.deltaY < 0 ? 1.18 : 1 / 1.18;
      const next = Math.min(Math.max(zoom * factor, 1), maxZoom);
      if (Math.abs(next - zoom) < 0.0001) return;
      pendingAnchorRef.current = { time, offset };
      setZoom(next);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [density, maxZoom, viewportWidth, zoom]);

  // Keep the playhead in view when zoomed in.
  useEffect(() => {
    if (zoom <= 1.0001) return;
    const scroll = scrollRef.current;
    if (!scroll || viewportWidth <= 0 || density <= 0) return;
    const x = playhead * density;
    const left = scroll.scrollLeft;
    const right = left + viewportWidth;
    const margin = viewportWidth * 0.12;
    if (x < left + margin) {
      scroll.scrollLeft = Math.max(0, x - margin * 1.4);
    } else if (x > right - margin) {
      scroll.scrollLeft = Math.min(
        Math.max(0, timelineWidth - viewportWidth),
        x - viewportWidth + margin * 1.4,
      );
    }
  }, [density, playhead, timelineWidth, viewportWidth, zoom]);

  const timeFromClientX = useCallback(
    (clientX: number): number => {
      const content = contentRef.current;
      if (!content || density <= 0) return 0;
      const rect = content.getBoundingClientRect();
      const raw = (clientX - rect.left) / density;
      const clamped = Math.min(Math.max(raw, 0), safeDuration);
      return Math.round(clamped * 1000) / 1000;
    },
    [density, safeDuration],
  );

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || viewportWidth <= 0 || density <= 0) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(viewportWidth * dpr));
    const pixelHeight = Math.max(1, Math.round(CANVAS_HEIGHT * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, viewportWidth, CANVAS_HEIGHT);
    context.direction = "ltr";

    const styles = getComputedStyle(canvas);
    const gridColor = cssColor(styles, "--timeline-grid", "rgba(148,163,184,0.1)");
    const textColor = cssColor(styles, "--timeline-text", "#8fa1b3");
    const waveColor = cssColor(styles, "--timeline-wave", "#2dd4bf");
    const keyframeColor = cssColor(styles, "--timeline-keyframe", "rgba(251,191,36,0.55)");
    const separatorColor = cssColor(styles, "--timeline-separator", "rgba(148,163,184,0.18)");
    const centerColor = cssColor(styles, "--timeline-center", "rgba(148,163,184,0.22)");
    const scrollLeft = scrollRef.current?.scrollLeft ?? 0;
    const visibleStart = scrollLeft / density;
    const visibleEnd = (scrollLeft + viewportWidth) / density;
    const step = niceStep(density);
    const minorStep = step / 5;

    // Ruler and background grid.
    context.lineWidth = 1;
    context.font = '11px "Inter Variable", "Noto Sans Arabic", sans-serif';
    context.textBaseline = "middle";
    context.textAlign = "left";
    const firstTick = Math.ceil((visibleStart - 1e-7) / step) * step;
    for (let tick = firstTick; tick <= visibleEnd + step * 0.25; tick += step) {
      const x = Math.round(tick * density - scrollLeft) + 0.5;
      if (x < -1 || x > viewportWidth + 1) continue;
      context.strokeStyle = gridColor;
      context.beginPath();
      context.moveTo(x, RULER_HEIGHT);
      context.lineTo(x, CANVAS_HEIGHT);
      context.stroke();
      context.strokeStyle = separatorColor;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, 8);
      context.stroke();
      context.fillStyle = textColor;
      context.fillText(formatRulerTime(tick, step, safeDuration >= 3600), x + 5, 18);
      if (minorStep * density >= 6) {
        for (let minor = 1; minor < 5; minor += 1) {
          const minorTick = tick + minorStep * minor;
          const minorX = Math.round(minorTick * density - scrollLeft) + 0.5;
          if (minorX < 0 || minorX > viewportWidth) continue;
          context.strokeStyle = gridColor;
          context.beginPath();
          context.moveTo(minorX, 0);
          context.lineTo(minorX, 4);
          context.stroke();
        }
      }
    }
    context.strokeStyle = separatorColor;
    context.beginPath();
    context.moveTo(0, RULER_HEIGHT + 0.5);
    context.lineTo(viewportWidth, RULER_HEIGHT + 0.5);
    context.stroke();

    const waveTop = RULER_HEIGHT + 8;
    const waveBottom = CANVAS_HEIGHT - 8;
    const centerY = (waveTop + waveBottom) / 2;
    const halfHeight = (waveBottom - waveTop) / 2;

    context.strokeStyle = centerColor;
    context.beginPath();
    context.moveTo(0, Math.round(centerY) + 0.5);
    context.lineTo(viewportWidth, Math.round(centerY) + 0.5);
    context.stroke();

    // Keyframe markers, hidden when they would be denser than a few pixels.
    const showKeyframes =
      hasVideo &&
      keyframes.length > 1 &&
      ((keyframes[keyframes.length - 1] - keyframes[0]) / (keyframes.length - 1)) * density >= 5;
    if (showKeyframes) {
      const startIndex = Math.max(0, lowerBound(keyframes, visibleStart) - 1);
      context.strokeStyle = keyframeColor;
      context.lineWidth = 1;
      for (let index = startIndex; index < keyframes.length; index += 1) {
        const time = keyframes[index];
        if (time > visibleEnd) break;
        const x = Math.round(time * density - scrollLeft) + 0.5;
        if (x < -1 || x > viewportWidth + 1) continue;
        context.beginPath();
        context.moveTo(x, RULER_HEIGHT + 2);
        context.lineTo(x, CANVAS_HEIGHT - 2);
        context.stroke();
      }
    }

    // Waveform.
    const peakMin = peaksMin;
    const peakMax = peaksMax;
    if (peakMin && peakMax && peakMin.length > 0) {
      const peakCount = peakMin.length;
      const peakRate = peakCount / safeDuration;
      const peaksPerPixel = peakRate / density;
      context.fillStyle = waveColor;
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 0.86;
      const deviceWidth = canvas.width;
      const centerDevice = centerY * dpr;
      const halfDevice = halfHeight * dpr;
      if (peaksPerPixel >= 1) {
        for (let x = 0; x < deviceWidth; x += 1) {
          const t0 = (scrollLeft + x / dpr) / density;
          const t1 = (scrollLeft + (x + 1) / dpr) / density;
          let start = Math.floor(t0 * peakRate);
          let end = Math.ceil(t1 * peakRate);
          if (start >= peakCount) break;
          start = Math.max(0, start);
          end = Math.min(peakCount, Math.max(start + 1, end));
          let low = 0;
          let high = 0;
          for (let index = start; index < end; index += 1) {
            if (peakMin[index] < low) low = peakMin[index];
            if (peakMax[index] > high) high = peakMax[index];
          }
          const yTop = centerDevice - high * halfDevice;
          const yBottom = centerDevice - low * halfDevice;
          const height = Math.max(1, yBottom - yTop);
          context.fillRect(x, yTop, 1, height);
        }
      } else {
        const start = Math.max(0, Math.floor((scrollLeft / density) * peakRate) - 1);
        const end = Math.min(
          peakCount,
          Math.ceil(((scrollLeft + viewportWidth) / density) * peakRate) + 1,
        );
        if (end > start) {
          context.beginPath();
          for (let index = start; index < end; index += 1) {
            const x = (((index + 0.5) / peakRate) * density - scrollLeft) * dpr;
            const y = centerDevice - peakMax[index] * halfDevice;
            if (index === start) context.moveTo(x, y);
            else context.lineTo(x, y);
          }
          for (let index = end - 1; index >= start; index -= 1) {
            const x = (((index + 0.5) / peakRate) * density - scrollLeft) * dpr;
            const y = centerDevice - peakMin[index] * halfDevice;
            context.lineTo(x, y);
          }
          context.closePath();
          context.fill();
        }
      }
      context.restore();
    }

    if (showKeyframes) {
      context.strokeStyle = keyframeColor;
      context.lineWidth = 2;
      const startIndex = Math.max(0, lowerBound(keyframes, visibleStart) - 1);
      for (let index = startIndex; index < keyframes.length; index += 1) {
        const time = keyframes[index];
        if (time > visibleEnd) break;
        const x = Math.round(time * density - scrollLeft) + 0.5;
        if (x < 0 || x > viewportWidth) continue;
        context.beginPath();
        context.moveTo(x, RULER_HEIGHT + 1);
        context.lineTo(x, RULER_HEIGHT + 7);
        context.stroke();
      }
    }
  }, [density, hasVideo, keyframes, peaksMax, peaksMin, safeDuration, theme, viewportWidth]);

  useEffect(() => {
    drawRef.current = drawCanvas;
    drawCanvas();
  }, [drawCanvas]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        drawRef.current();
      });
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      element.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const onRulerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onScrubStart();
    rulerDragRef.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    onSeek(timeFromClientX(event.clientX));
  };

  const onRulerPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (rulerDragRef.current !== event.pointerId) return;
    onSeek(timeFromClientX(event.clientX));
  };

  const releaseRuler = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (rulerDragRef.current !== event.pointerId) return;
    rulerDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onContentPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if (!duration) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    contentDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startTime: timeFromClientX(event.clientX),
      moved: false,
    };
  };

  const onContentPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = contentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startClientX) < 4) return;
    if (!drag.moved) {
      drag.moved = true;
      onScrubStart();
    }
    const current = timeFromClientX(event.clientX);
    onSelectionChange(
      Math.round(Math.min(drag.startTime, current) * 1000) / 1000,
      Math.round(Math.max(drag.startTime, current) * 1000) / 1000,
    );
  };

  const onContentPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = contentDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    contentDragRef.current = null;
    if (!drag.moved) onSeek(timeFromClientX(event.clientX));
  };

  const onContentPointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    uniqueCancel(event, contentRef.current, () => {
      contentDragRef.current = null;
    });
  };

  const onHandlePointerDown = (which: "start" | "end", event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || selectionStart === null || selectionEnd === null) return;
    event.preventDefault();
    event.stopPropagation();
    onScrubStart();
    event.currentTarget.setPointerCapture(event.pointerId);
    handleDragRef.current = {
      pointerId: event.pointerId,
      which,
      fixed: which === "start" ? selectionEnd : selectionStart,
    };
  };

  const onHandlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = handleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const time = timeFromClientX(event.clientX);
    if (drag.which === "start") {
      const nextStart = Math.min(Math.max(time, 0), Math.max(0, drag.fixed - MIN_SEGMENT_DURATION));
      onSelectionChange(nextStart, drag.fixed);
    } else {
      const nextEnd = Math.min(
        Math.max(time, drag.fixed + MIN_SEGMENT_DURATION),
        safeDuration,
      );
      onSelectionChange(drag.fixed, nextEnd);
    }
  };

  const onHandlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = handleDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    handleDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const selectionValid =
    selectionStart !== null &&
    selectionEnd !== null &&
    selectionEnd - selectionStart >= MIN_SEGMENT_DURATION;

  const status = waveformLoading
    ? { icon: <LoaderCircle size={16} className="spin" />, text: t("timeline.loadingWaveform"), tone: "loading" }
    : !hasAudio
      ? { icon: <AudioLines size={16} />, text: t("timeline.noAudio"), tone: "muted" }
      : waveformError
        ? { icon: <TriangleAlert size={16} />, text: t("timeline.waveformUnavailable"), tone: "warning" }
        : null;

  const clipLabels = useMemo(
    () =>
      clips.map((clip, index) => ({
        clip,
        index: index + 1,
        left: percent(clip.start),
        width: Math.max(0, percent(clip.end) - percent(clip.start)),
        widthPx: ((clip.end - clip.start) / safeDuration) * timelineWidth,
      })),
    [clips, percent, safeDuration, timelineWidth],
  );
  const removalLabels = useMemo(
    () =>
      removals.map((removal, index) => ({
        removal,
        index: index + 1,
        left: percent(removal.start),
        width: Math.max(0, percent(removal.end) - percent(removal.start)),
        widthPx: ((removal.end - removal.start) / safeDuration) * timelineWidth,
      })),
    [percent, removals, safeDuration, timelineWidth],
  );

  return (
    <section className="timeline-card" data-testid="timeline">
      <div className="timeline-head">
        <div className="timeline-heading">
          <span className="panel-title">{t("timeline.title")}</span>
          <span className="timeline-hint">{t("timeline.dragHint")}</span>
        </div>
        <div className="timeline-head-actions">
          <div className={`timeline-option ${stopAtSelectionEndDisabled ? "is-disabled" : ""}`}>
            <span
              className="timeline-option-label"
              id={stopAtEndId}
              title={stopAtSelectionEndDisabled ? t("timeline.stopAtEndLooping") : undefined}
            >
              {t("timeline.stopAtEnd")}
            </span>
            <span className="sr-only" id={stopAtEndHintId}>
              {t("timeline.stopAtEndHint")}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={stopAtSelectionEnd}
              aria-labelledby={stopAtEndId}
              aria-describedby={stopAtEndHintId}
              className={`switch ${stopAtSelectionEnd ? "is-on" : ""}`}
              onClick={onToggleStopAtSelectionEnd}
              disabled={stopAtSelectionEndDisabled}
              title={
                stopAtSelectionEndDisabled
                  ? t("timeline.stopAtEndLooping")
                  : t("timeline.stopAtEndHint")
              }
              data-testid="stop-at-selection-end"
            >
              <span className="switch-thumb" />
            </button>
          </div>
          <div className="timeline-tools">
            <button
              type="button"
              className="icon-button small"
              onClick={() => zoomBy(1 / 1.5)}
              disabled={zoom <= 1.0001}
              aria-label={t("timeline.zoomOut")}
              title={t("timeline.zoomOut")}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              className="icon-button small"
              onClick={() => zoomBy(1.5)}
              disabled={zoom >= maxZoom - 0.0001}
              aria-label={t("timeline.zoomIn")}
              title={t("timeline.zoomIn")}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="icon-button small"
              onClick={zoomToFit}
              disabled={zoom <= 1.0001}
              aria-label={t("timeline.zoomFit")}
              title={t("timeline.zoomFit")}
            >
              <Maximize2 size={15} />
            </button>
          </div>
        </div>
      </div>
      <div className="timeline-viewport">
        <div className="timeline-scroll" ref={scrollRef} dir="ltr">
          <div
            className="timeline-content"
            ref={contentRef}
            style={{ width: `${timelineWidth}px`, height: `${CANVAS_HEIGHT}px` }}
            onPointerDown={onContentPointerDown}
            onPointerMove={onContentPointerMove}
            onPointerUp={onContentPointerUp}
            onPointerCancel={onContentPointerCancel}
            role="group"
            aria-label={t("timeline.regionLabel")}
          >
            <canvas
              ref={canvasRef}
              className="timeline-canvas"
              style={{ width: `${viewportWidth}px`, height: `${CANVAS_HEIGHT}px` }}
              aria-hidden="true"
            />
            {clipLabels.map(({ clip, index, left, width, widthPx }) => (
              <div
                key={`clip-${clip.id}`}
                className="range-block range-keep"
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`${t("timeline.legendClips")}: ${clip.name || t("clips.itemTitle", { index })}`}
              >
                {widthPx > 56 ? (
                  <span className="range-chip">
                    <span dir="auto">
                      {clip.name.trim() || t("timeline.clipChip", { index })}
                    </span>
                  </span>
                ) : null}
              </div>
            ))}
            {removalLabels.map(({ removal, index, left, width, widthPx }) => (
              <div
                key={`removal-${removal.id}`}
                className="range-block range-remove"
                style={{ left: `${left}%`, width: `${width}%` }}
                title={t("removals.itemTitle", { index })}
              >
                {widthPx > 56 ? (
                  <span className="range-chip">
                    <span>{t("timeline.removeChip", { index })}</span>
                  </span>
                ) : null}
              </div>
            ))}
            {selectionValid && selectionStart !== null && selectionEnd !== null ? (
              <>
                <div
                  className="selection-overlay"
                  style={{
                    left: `${percent(selectionStart)}%`,
                    width: `${Math.max(percent(selectionEnd) - percent(selectionStart), 0)}%`,
                  }}
                  aria-hidden="true"
                />
                <div
                  className="selection-handle selection-handle-start"
                  style={{ left: `${percent(selectionStart)}%` }}
                  onPointerDown={(event) => onHandlePointerDown("start", event)}
                  onPointerMove={onHandlePointerMove}
                  onPointerUp={onHandlePointerUp}
                  onPointerCancel={onHandlePointerUp}
                  aria-hidden="true"
                  data-testid="selection-handle-start"
                  title={t("timeline.selectionHandleIn")}
                >
                  <span />
                </div>
                <div
                  className="selection-handle selection-handle-end"
                  style={{ left: `${percent(selectionEnd)}%` }}
                  onPointerDown={(event) => onHandlePointerDown("end", event)}
                  onPointerMove={onHandlePointerMove}
                  onPointerUp={onHandlePointerUp}
                  onPointerCancel={onHandlePointerUp}
                  aria-hidden="true"
                  data-testid="selection-handle-end"
                  title={t("timeline.selectionHandleOut")}
                >
                  <span />
                </div>
              </>
            ) : null}
            <div
              className="timeline-playhead"
              style={{ left: `${percent(playhead)}%` }}
              aria-hidden="true"
            />
            <div
              className="ruler-hit"
              role="slider"
              tabIndex={0}
              aria-label={t("timeline.rulerAria")}
              aria-valuemin={0}
              aria-valuemax={Math.round(safeDuration * 1000)}
              aria-valuenow={Math.round(playhead * 1000)}
              aria-valuetext={formatTime(playhead)}
              onPointerDown={onRulerPointerDown}
              onPointerMove={onRulerPointerMove}
              onPointerUp={releaseRuler}
              onPointerCancel={releaseRuler}
              data-testid="timeline-ruler"
            />
          </div>
        </div>
        {status ? (
          <div className={`timeline-status timeline-status-${status.tone}`} aria-live="polite">
            <span className="timeline-status-icon" aria-hidden="true">{status.icon}</span>
            <span>{status.text}</span>
          </div>
        ) : null}
      </div>
      <div className="timeline-legend">
        <span className="legend-item">
          <span className="legend-swatch keep" aria-hidden="true" />
          {t("timeline.legendClips")}
        </span>
        <span className="legend-item">
          <span className="legend-swatch remove" aria-hidden="true" />
          {t("timeline.legendRemovals")}
        </span>
        <span className="legend-item">
          <span className="legend-swatch selection" aria-hidden="true" />
          {t("timeline.legendSelection")}
        </span>
        {hasVideo && keyframes.length > 1 ? (
          <span className="legend-item">
            <span className="legend-keyframe" aria-hidden="true" />
            {t("timeline.legendKeyframes")}
          </span>
        ) : null}
      </div>
    </section>
  );
}

function uniqueCancel(
  event: ReactPointerEvent<HTMLDivElement>,
  element: HTMLDivElement | null,
  callback: () => void,
): void {
  callback();
  if (element?.hasPointerCapture(event.pointerId)) {
    element.releasePointerCapture(event.pointerId);
  }
}
