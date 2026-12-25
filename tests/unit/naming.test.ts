import { describe, expect, it } from "vitest";
import {
  candidateFileNames,
  fileNameKey,
  normaliseStem,
  pickUniqueFileName,
  sanitizeStem,
  stripMatchingExtension,
} from "../../src/shared/naming";

describe("file naming", () => {
  it("sanitizes characters that break filesystems", () => {
    expect(sanitizeStem('a/b\\c:d*e?f"g<h>i|j')).toBe("a b c d e f g h i j");
    expect(sanitizeStem("  hello   world  ")).toBe("hello world");
    expect(sanitizeStem("...hidden...")).toBe("hidden");
    expect(sanitizeStem("", "fallback")).toBe("fallback");
    expect(sanitizeStem("con")).toBe("con-");
    expect(sanitizeStem("intro.mp4", "fallback")).toBe("intro.mp4");
  });

  it("strips a matching extension only", () => {
    expect(stripMatchingExtension("intro.mp4", ".mp4")).toBe("intro");
    expect(stripMatchingExtension("intro.MP4", ".mp4")).toBe("intro");
    expect(stripMatchingExtension("intro.mkv", ".mp4")).toBe("intro.mkv");
    expect(stripMatchingExtension("intro", ".mp4")).toBe("intro");
  });

  it("normalises clip names", () => {
    expect(normaliseStem(" My clip ", ".mp4", "fallback")).toBe("My clip");
    expect(normaliseStem("take 1.mp4", ".mp4", "fallback")).toBe("take 1");
    expect(normaliseStem("", ".mp3", "fallback")).toBe("fallback");
    expect(normaliseStem("a/b", ".wav", "fallback")).toBe("a b");
  });

  it("generates collision-free candidates", () => {
    expect(candidateFileNames("clip", ".mp4", 3)).toEqual(["clip.mp4", "clip (1).mp4", "clip (2).mp4"]);
    const taken = new Set(["clip.mp4", "clip (1).mp4"]);
    expect(pickUniqueFileName("clip", ".mp4", (name) => taken.has(name))).toBe("clip (2).mp4");
    expect(fileNameKey("Clip.MP4")).toBe("clip.mp4");
  });

  it("keeps names within a reasonable length", () => {
    const long = "a".repeat(300);
    expect(Array.from(sanitizeStem(long)).length).toBeLessThanOrEqual(100);
  });
});
