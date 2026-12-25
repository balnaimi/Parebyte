import type { ClipSegment, RemovalSegment } from "./types";

export const MIN_SEGMENT_DURATION = 0.05;
export const RANGE_EPSILON = 0.0005;

export interface TimeRange {
  start: number;
  end: number;
}

export interface SelectionRange {
  start: number | null;
  end: number | null;
}

export function clampRange(range: TimeRange, duration: number): TimeRange {
  const start = Math.min(Math.max(range.start, 0), Math.max(duration, 0));
  const end = Math.min(Math.max(range.end, 0), Math.max(duration, 0));
  return { start, end };
}

export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd - RANGE_EPSILON && aEnd > bStart + RANGE_EPSILON;
}

/**
 * Video clips must start on a keyframe for stream-copy cutting.
 * Snaps to the closest keyframe at or before the requested start.
 */
export function snapClipStart(
  requestedStart: number,
  keyframes: readonly number[],
  duration: number,
  hasVideo: boolean,
): number {
  const start = Math.min(Math.max(requestedStart, 0), duration);
  if (!hasVideo || keyframes.length === 0) return start;
  if (start <= RANGE_EPSILON) return 0;
  let candidate: number | null = null;
  for (const keyframe of keyframes) {
    if (keyframe <= start + 1e-6) candidate = keyframe;
    else break;
  }
  if (candidate !== null) return Math.min(candidate, duration);
  const first = keyframes.find((keyframe) => keyframe >= 0);
  return first !== undefined ? Math.min(first, duration) : start;
}

/**
 * Cutting out a section means the next kept part starts on a keyframe.
 * The removal expands forward to the next keyframe, or to the end of the file.
 */
export function snapRemovalEnd(
  requestedEnd: number,
  keyframes: readonly number[],
  duration: number,
  hasVideo: boolean,
): number {
  const end = Math.min(Math.max(requestedEnd, 0), duration);
  if (!hasVideo || keyframes.length === 0) return end;
  for (const keyframe of keyframes) {
    if (keyframe >= end - 1e-6) return Math.min(keyframe, duration);
  }
  return duration;
}

export function mergeRanges(ranges: readonly TimeRange[], joinAdjacent = true): TimeRange[] {
  const sorted = ranges
    .map((range) => ({ start: range.start, end: range.end }))
    .filter((range) => range.end - range.start > RANGE_EPSILON)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TimeRange[] = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && (range.start < previous.end - RANGE_EPSILON || (joinAdjacent && range.start <= previous.end + RANGE_EPSILON))) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/** Returns the parts that remain after removing the given ranges. */
export function computeKeptParts(duration: number, removals: readonly TimeRange[]): TimeRange[] {
  const merged = mergeRanges(removals, true);
  const parts: TimeRange[] = [];
  let cursor = 0;
  for (const removal of merged) {
    const start = Math.min(Math.max(removal.start, 0), duration);
    const end = Math.min(Math.max(removal.end, 0), duration);
    if (start > cursor + RANGE_EPSILON) {
      parts.push({ start: cursor, end: start });
    }
    cursor = Math.max(cursor, end);
  }
  if (duration > cursor + RANGE_EPSILON) {
    parts.push({ start: cursor, end: duration });
  }
  return parts.filter((part) => part.end - part.start > RANGE_EPSILON);
}

export function clipOverlapsAny(
  range: TimeRange,
  clips: readonly TimeRange[],
  removals: readonly TimeRange[],
): boolean {
  return (
    clips.some((clip) => rangesOverlap(range.start, range.end, clip.start, clip.end)) ||
    removals.some((removal) => rangesOverlap(range.start, range.end, removal.start, removal.end))
  );
}

export function removalOverlapsClip(range: TimeRange, clips: readonly TimeRange[]): boolean {
  return clips.some((clip) => rangesOverlap(range.start, range.end, clip.start, clip.end));
}

export function removalOverlapsOrTouchesRemoval(range: TimeRange, removals: readonly TimeRange[]): boolean {
  return removals.some(
    (removal) =>
      range.start <= removal.end + RANGE_EPSILON && range.end >= removal.start - RANGE_EPSILON,
  );
}

export function selectionIsComplete(selection: SelectionRange): selection is { start: number; end: number } {
  return (
    selection.start !== null &&
    selection.end !== null &&
    Number.isFinite(selection.start) &&
    Number.isFinite(selection.end) &&
    selection.end - selection.start >= MIN_SEGMENT_DURATION
  );
}

export function effectiveClipRange(
  selection: { start: number; end: number },
  duration: number,
  keyframes: readonly number[],
  hasVideo: boolean,
): TimeRange {
  const end = Math.min(Math.max(selection.end, 0), duration);
  const start = snapClipStart(Math.min(Math.max(selection.start, 0), duration), keyframes, duration, hasVideo);
  return { start: Math.min(start, end), end };
}

export function effectiveRemovalRange(
  selection: { start: number; end: number },
  duration: number,
  keyframes: readonly number[],
  hasVideo: boolean,
): TimeRange {
  const start = Math.min(Math.max(selection.start, 0), duration);
  const end = snapRemovalEnd(Math.max(selection.end, 0), keyframes, duration, hasVideo);
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

export function sortClips(clips: readonly ClipSegment[]): ClipSegment[] {
  return [...clips].sort((a, b) => a.start - b.start || a.end - b.end);
}

export function sortRemovals(removals: readonly RemovalSegment[]): RemovalSegment[] {
  return [...removals].sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Replaces overlapping or adjacent removals with a single merged item. */
export function mergeRemovalSegments(removals: readonly RemovalSegment[], makeId: () => string): RemovalSegment[] {
  const merged = mergeRanges(removals, true);
  return merged.map((range) => ({ id: makeId(), start: range.start, end: range.end }));
}
