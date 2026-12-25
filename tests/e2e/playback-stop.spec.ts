import { expect, test } from "@playwright/test";
import { promises as fs } from "node:fs";
import { fixtureFiles, launchApp, openMediaViaDialog, waitForPreview } from "./helpers";

test("stops playback at the selection end by default and can continue when disabled", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video);
    await waitForPreview(page);

    await page.getByTestId("in-field").fill("00:01.000");
    await page.getByTestId("in-field").press("Enter");
    await page.getByTestId("out-field").fill("00:02.000");
    await page.getByTestId("out-field").press("Enter");
    await expect(page.getByTestId("add-clip")).toBeEnabled();

    const stopSwitch = page.getByTestId("stop-at-selection-end");
    await expect(stopSwitch).toHaveAttribute("aria-checked", "true");

    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return Math.abs(media.currentTime - 1) < 0.02;
    });

    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return !media.paused && media.currentTime > 1.05;
    });
    await page.waitForFunction(
      () => {
        const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
        return media.paused && media.currentTime >= 1.99;
      },
      undefined,
      { timeout: 5_000 },
    );

    const stopped = await page.evaluate(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return { currentTime: media.currentTime, paused: media.paused };
    });
    expect(stopped.paused).toBe(true);
    expect(stopped.currentTime).toBeCloseTo(2, 2);
    await expect(page.locator(".time-current")).toHaveText("00:02.000");

    await stopSwitch.click();
    await expect(stopSwitch).toHaveAttribute("aria-checked", "false");
    await expect
      .poll(async () => {
        const saved = JSON.parse(await fs.readFile(handle.settingsFile, "utf8")) as { stopAtSelectionEnd?: boolean };
        return saved.stopAtSelectionEnd;
      })
      .toBe(false);

    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return Math.abs(media.currentTime - 1) < 0.02;
    });
    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return !media.paused && media.currentTime > 2.25;
    });

    const continued = await page.evaluate(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return { currentTime: media.currentTime, paused: media.paused };
    });
    expect(continued.paused).toBe(false);
    expect(continued.currentTime).toBeGreaterThan(2.25);
    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return media.paused;
    });
  } finally {
    await handle.close();
  }
});
