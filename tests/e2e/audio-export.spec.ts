import { expect, test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { parseTime } from "../../src/shared/time";
import {
  addClipThroughFields,
  addRemovalThroughFields,
  fixtureFiles,
  launchApp,
  openMediaViaDialog,
  readLocaleMessages,
  waitForPreview,
  waitForWaveform,
} from "./helpers";
import { probeDuration } from "../support/mediaFixtures";

test("edits audio with the waveform, keyboard shortcuts, and a lossless FLAC export", async () => {
  const handle = await launchApp();
  const { page } = handle;
  const outputDir = path.join(handle.tempRoot, "audio-output");
  await fs.mkdir(outputDir, { recursive: true });
  try {
    const english = await readLocaleMessages("en");
    const previewMessages = english.messages.preview as Record<string, unknown>;
    const exportMessages = english.messages.export as Record<string, unknown>;

    await openMediaViaDialog(page, handle, fixtureFiles.audioFlac, outputDir);
    await waitForPreview(page);
    await waitForWaveform(page);

    await expect(page.locator(".audio-stage-art")).toBeVisible();
    await expect(page.locator(".audio-art-label")).toHaveText(String(previewMessages.audioLabel));

    // Keyboard seeking and the I/O shortcuts.
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(150);
    await page.keyboard.press("i");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(150);
    await page.keyboard.press("o");
    await page.waitForTimeout(150);
    const inValue = parseTime(await page.getByTestId("in-field").inputValue());
    const outValue = parseTime(await page.getByTestId("out-field").inputValue());
    expect(inValue).not.toBeNull();
    expect(outValue).not.toBeNull();
    expect(Math.abs((inValue ?? 0) - 1)).toBeLessThan(0.06);
    expect(Math.abs((outValue ?? 0) - 4)).toBeLessThan(0.06);
    await page.getByTestId("clear-selection").click();

    await addClipThroughFields(page, { start: "00:02.000", end: "00:04.000" });
    await expect(page.locator(".range-item .rename-input").first()).toHaveValue("clip-01");
    await addRemovalThroughFields(page, { start: "00:05.000", end: "00:06.000" });

    await page.getByTestId("open-export").click();
    await expect(page.getByTestId("export-modal")).toBeVisible();
    await page.getByTestId("export-change-folder").click();
    await expect(page.locator(".modal-panel .folder-path").first()).toHaveText(outputDir);
    await expect(page.getByTestId("export-start")).toBeEnabled();
    const modal = page.getByTestId("export-modal");
    await expect(modal).toContainText("clip-01.flac");
    await expect(modal).toContainText("audio-edited.flac");
    await expect(modal).toContainText(String(exportMessages.flacBadge));
    await expect(modal).toContainText(String(exportMessages.flacInfo));

    await page.getByTestId("export-start").click();
    await expect(page.getByTestId("export-done")).toBeVisible({ timeout: 60_000 });

    const clipPath = path.join(outputDir, "clip-01.flac");
    const joinedPath = path.join(outputDir, "audio-edited.flac");
    expect((await fs.stat(clipPath)).size).toBeGreaterThan(1000);
    expect((await fs.stat(joinedPath)).size).toBeGreaterThan(1000);
    expect(Math.abs((await probeDuration(clipPath)) - 2)).toBeLessThan(0.05);
    expect(Math.abs((await probeDuration(joinedPath)) - 7)).toBeLessThan(0.05);
  } finally {
    await handle.close();
  }
});
