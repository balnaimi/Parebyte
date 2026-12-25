import { expect, test } from "@playwright/test";
import { launchApp, fixtureFiles, openMediaViaDialog, waitForPreview, waitForWaveform } from "./helpers";

test("prepares a proxy preview for Matroska input", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.videoMkv);
    await waitForPreview(page, 90_000);
    await waitForWaveform(page);
    await expect(page.locator(".stage-badge")).toHaveText("Preview copy");
    const state = await page.evaluate(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return { readyState: media.readyState, duration: media.duration, src: media.src };
    });
    expect(state.readyState).toBeGreaterThanOrEqual(2);
    expect(state.duration).toBeGreaterThan(7.5);
    expect(state.src.startsWith("parebyte://media/")).toBe(true);
  } finally {
    await handle.close();
  }
});
