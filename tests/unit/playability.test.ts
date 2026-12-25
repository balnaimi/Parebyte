import { describe, expect, it } from "vitest";
import { isDirectPlayable } from "../../src/main/playability";

describe("direct playback classification", () => {
  it("plays common MP4 H.264/AAC directly", () => {
    expect(isDirectPlayable(".mp4", "video", { codec: "h264", pixelFormat: "yuv420p" }, { codec: "aac" })).toBe(true);
    expect(isDirectPlayable(".mov", "video", { codec: "h264", pixelFormat: "yuv420p" }, undefined)).toBe(true);
  });

  it("routes unsupported codecs and containers through the proxy", () => {
    expect(isDirectPlayable(".mkv", "video", { codec: "h264", pixelFormat: "yuv420p" }, { codec: "aac" })).toBe(false);
    expect(isDirectPlayable(".mp4", "video", { codec: "hevc", pixelFormat: "yuv420p" }, { codec: "aac" })).toBe(false);
    expect(isDirectPlayable(".mp4", "video", { codec: "h264", pixelFormat: "yuv420p10le" }, { codec: "aac" })).toBe(false);
    expect(isDirectPlayable(".mp4", "video", { codec: "h264", pixelFormat: "yuv420p" }, { codec: "ac3" })).toBe(false);
    expect(isDirectPlayable(".webm", "video", { codec: "vp9" }, { codec: "opus" })).toBe(true);
  });

  it("handles audio containers", () => {
    expect(isDirectPlayable(".mp3", "audio", undefined, { codec: "mp3" })).toBe(true);
    expect(isDirectPlayable(".flac", "audio", undefined, { codec: "flac" })).toBe(true);
    expect(isDirectPlayable(".wav", "audio", undefined, { codec: "pcm_s16le" })).toBe(true);
    expect(isDirectPlayable(".aiff", "audio", undefined, { codec: "pcm_s16be" })).toBe(false);
    expect(isDirectPlayable(".aac", "audio", undefined, { codec: "aac" })).toBe(false);
  });
});
