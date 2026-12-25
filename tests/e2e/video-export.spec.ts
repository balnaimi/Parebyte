import { expect, test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  addClipThroughFields,
  addRemovalThroughFields,
  fixtureFiles,
  launchApp,
  openMediaViaDialog,
  waitForPreview,
  waitForWaveform,
} from "./helpers";
import { colorAtTime, decodeFrameColors, probeDuration } from "../support/mediaFixtures";

test("previews video, builds named clips and a cut-out, exports, and confirms replacement", async () => {
  const handle = await launchApp();
  const { page } = handle;
  const outputDir = path.join(handle.tempRoot, "output");
  await fs.mkdir(outputDir, { recursive: true });
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video, outputDir);
    await waitForPreview(page);
    await waitForWaveform(page);

    const info = await page.evaluate(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return { readyState: media.readyState, duration: media.duration, width: media.videoWidth, height: media.videoHeight };
    });
    expect(info.readyState).toBeGreaterThanOrEqual(2);
    expect(info.duration).toBeCloseTo(8, 1);
    expect(info.width).toBe(320);

    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return media.currentTime > 0.15 && !media.paused;
    });
    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return media.paused;
    });

    await addClipThroughFields(page, { start: "00:02.000", end: "00:04.500", name: "intro" });
    await expect(page.locator(".range-item .rename-input").first()).toHaveValue("intro");
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");

    await addRemovalThroughFields(page, { start: "00:04.000", end: "00:06.000" });
    await expect(page.locator('[data-testid="range-panel-removals"]')).toContainText("Removed section 1");
    await expect(page.locator('[data-testid="removals-tab"] .count-badge')).toHaveText("1");

    await page.getByTestId("open-export").click();
    await expect(page.getByTestId("export-modal")).toBeVisible();
    await page.getByTestId("export-change-folder").click();
    await expect(page.locator(".modal-panel .folder-path").first()).toHaveText(outputDir);
    await expect(page.getByTestId("export-start")).toBeEnabled();
    const modal = page.getByTestId("export-modal");
    await expect(modal).toContainText("intro.mp4");
    await expect(modal).toContainText("video-edited.mp4");

    await page.getByTestId("export-start").click();
    await expect(page.getByTestId("export-done")).toBeVisible({ timeout: 60_000 });
    await expect(modal).toContainText("Export complete");

    const introPath = path.join(outputDir, "intro.mp4");
    const cutoutPath = path.join(outputDir, "video-edited.mp4");
    expect((await fs.stat(introPath)).size).toBeGreaterThan(1000);
    expect((await fs.stat(cutoutPath)).size).toBeGreaterThan(1000);
    expect(await probeDuration(introPath)).toBeGreaterThan(2.4);
    expect(await probeDuration(introPath)).toBeLessThan(2.8);
    const introColors = await decodeFrameColors(introPath, 10);
    expect(colorAtTime(introColors, 0.2)).toBe("lime");
    expect(colorAtTime(introColors, 2.1)).toBe("blue");
    const cutoutColors = await decodeFrameColors(cutoutPath, 10);
    expect(colorAtTime(cutoutColors, 0.5)).toBe("red");
    expect(colorAtTime(cutoutColors, 2.4)).toBe("lime");
    expect(colorAtTime(cutoutColors, 4.4)).toBe("yellow");

    await page.getByTestId("export-done").click();
    await expect(page.getByTestId("export-modal")).toHaveCount(0);

    await page.getByTestId("open-another").click();
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");

    await page.getByTestId("open-another").click();
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.getByTestId("confirm-action").click();
    await expect(page.getByTestId("confirm-dialog")).toHaveCount(0);
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("0", { timeout: 30_000 });
    await expect(page.locator('[data-testid="removals-tab"] .count-badge')).toHaveText("0");
  } finally {
    await handle.close();
  }
});
