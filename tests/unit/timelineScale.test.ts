import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  computeTimelineMaxZoom,
} from "../../src/renderer/timelineScale";

describe("timeline zoom limits", () => {
  it("allows deep zoom into recordings longer than ten minutes", () => {
    const duration = 600;
    const maxZoom = computeTimelineMaxZoom(1000, duration);
    expect(maxZoom).toBeGreaterThan(1000);
    expect(maxZoom).toBeLessThanOrEqual(MAX_ZOOM);
    expect(duration / maxZoom).toBeLessThan(0.5);
  });

  it("keeps long recordings zoomable at the density cap", () => {
    const duration = 2 * 60 * 60;
    const maxZoom = computeTimelineMaxZoom(1000, duration);
    expect(maxZoom).toBeGreaterThan(10_000);
    expect(duration / maxZoom).toBeLessThan(0.5);
  });

  it("still improves zoom for several-hour recordings", () => {
    const duration = 10 * 60 * 60;
    const maxZoom = computeTimelineMaxZoom(1000, duration);
    expect(duration / maxZoom).toBeLessThan(2);
  });

  it("falls back to fit for invalid inputs", () => {
    expect(computeTimelineMaxZoom(0, 600)).toBe(1);
    expect(computeTimelineMaxZoom(1000, 0)).toBe(1);
  });
});
