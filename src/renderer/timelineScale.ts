export const MAX_CONTENT_WIDTH = 24_000_000;
export const MAX_PIXELS_PER_SECOND = 4_000;
export const MAX_ZOOM = 20_000;

/**
 * Returns the largest zoom factor that keeps the linear timeline usable.
 * The limit is the smallest of the absolute zoom cap, the browser-safe content
 * width, and the maximum pixels-per-second density. A content width below the
 * Chromium element-width limit keeps very long recordings scrollable.
 */
export function computeTimelineMaxZoom(viewportWidth: number, duration: number): number {
  if (!(viewportWidth > 0) || !(duration > 0)) return 1;
  const byWidth = MAX_CONTENT_WIDTH / viewportWidth;
  const byDensity = (MAX_PIXELS_PER_SECOND * duration) / viewportWidth;
  return Math.max(1, Math.min(MAX_ZOOM, byWidth, byDensity));
}
