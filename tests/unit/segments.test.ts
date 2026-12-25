import { describe, expect, it } from "vitest";
import {
  MIN_SEGMENT_DURATION,
  computeKeptParts,
  effectiveClipRange,
  effectiveRemovalRange,
  mergeRanges,
  rangesOverlap,
  selectionIsComplete,
  snapClipStart,
  snapRemovalEnd,
} from "../../src/shared/segments";

const keyframes = [0, 2, 4, 6, 8, 10];

describe("keyframe snapping", () => {
  it("snaps a clip start backward to the previous keyframe", () => {
    expect(snapClipStart(0, keyframes, 12, true)).toBe(0);
    expect(snapClipStart(1.999, keyframes, 12, true)).toBe(0);
    expect(snapClipStart(2, keyframes, 12, true)).toBe(2);
    expect(snapClipStart(7.5, keyframes, 12, true)).toBe(6);
  });

  it("uses the first keyframe when the request precedes all keyframes", () => {
    expect(snapClipStart(0.5, [1, 3], 5, true)).toBe(1);
    expect(snapClipStart(0.5, [], 5, true)).toBe(0.5);
    expect(snapClipStart(3.2, keyframes, 12, false)).toBe(3.2);
  });

  it("extends removals forward to the next keyframe", () => {
    expect(snapRemovalEnd(3, keyframes, 12, true)).toBe(4);
    expect(snapRemovalEnd(3.9, keyframes, 12, true)).toBe(4);
    expect(snapRemovalEnd(4, keyframes, 12, true)).toBe(4);
    expect(snapRemovalEnd(9, keyframes, 12, true)).toBe(10);
    expect(snapRemovalEnd(11, keyframes, 12, true)).toBe(12);
    expect(snapRemovalEnd(3.2, keyframes, 12, false)).toBe(3.2);
  });

  it("builds effective ranges", () => {
    expect(effectiveClipRange({ start: 3.5, end: 5 }, 12, keyframes, true)).toEqual({ start: 2, end: 5 });
    expect(effectiveRemovalRange({ start: 3, end: 5.5 }, 12, keyframes, true)).toEqual({ start: 3, end: 6 });
  });
});

describe("ranges", () => {
  it("detects overlaps with an epsilon", () => {
    expect(rangesOverlap(0, 2, 2, 4)).toBe(false);
    expect(rangesOverlap(0, 2.001, 2, 4)).toBe(true);
    expect(rangesOverlap(1, 3, 2, 4)).toBe(true);
  });

  it("merges overlapping and adjacent ranges", () => {
    expect(mergeRanges([{ start: 5, end: 6 }, { start: 1, end: 2 }])).toEqual([
      { start: 1, end: 2 },
      { start: 5, end: 6 },
    ]);
    expect(mergeRanges([{ start: 1, end: 2.5 }, { start: 2.4, end: 4 }])).toEqual([{ start: 1, end: 4 }]);
    expect(mergeRanges([{ start: 1, end: 2 }, { start: 2, end: 4 }])).toEqual([{ start: 1, end: 4 }]);
    expect(mergeRanges([{ start: 1, end: 2 }, { start: 2, end: 4 }], false)).toEqual([
      { start: 1, end: 2 },
      { start: 2, end: 4 },
    ]);
  });

  it("computes the complement of removals", () => {
    expect(computeKeptParts(10, [{ start: 3, end: 5 }])).toEqual([
      { start: 0, end: 3 },
      { start: 5, end: 10 },
    ]);
    expect(computeKeptParts(10, [{ start: 0, end: 2 }, { start: 8, end: 10 }])).toEqual([{ start: 2, end: 8 }]);
    expect(computeKeptParts(10, [{ start: 0, end: 10 }])).toEqual([]);
    expect(computeKeptParts(10, [])).toEqual([{ start: 0, end: 10 }]);
  });

  it("validates complete selections", () => {
    expect(selectionIsComplete({ start: 0, end: 1 })).toBe(true);
    expect(selectionIsComplete({ start: 0, end: MIN_SEGMENT_DURATION / 2 })).toBe(false);
    expect(selectionIsComplete({ start: 2, end: null })).toBe(false);
    expect(selectionIsComplete({ start: 2, end: 2 })).toBe(false);
  });
});
