import { describe, expect, it } from "vitest";
import { sameWorkspaceSnapshot, type WorkspaceSnapshot } from "../../src/renderer/hooks/useWorkspaceHistory";

const base: WorkspaceSnapshot = {
  clips: [{ id: "clip-1", name: "Intro", start: 1, end: 3 }],
  removals: [{ id: "remove-1", start: 4, end: 5 }],
  clipName: "Take",
};

describe("workspace history snapshots", () => {
  it("treats equal content as unchanged", () => {
    expect(sameWorkspaceSnapshot(base, { ...base, clips: base.clips.map((clip) => ({ ...clip })) })).toBe(true);
  });

  it("detects clip, removal, and name changes", () => {
    expect(sameWorkspaceSnapshot(base, { ...base, clipName: "Other" })).toBe(false);
    expect(sameWorkspaceSnapshot(base, { ...base, clips: [{ ...base.clips[0], name: "Other" }] })).toBe(false);
    expect(sameWorkspaceSnapshot(base, { ...base, removals: [{ ...base.removals[0], end: 6 }] })).toBe(false);
    expect(sameWorkspaceSnapshot(base, { ...base, clips: [] })).toBe(false);
  });
});
