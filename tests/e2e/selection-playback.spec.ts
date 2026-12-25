import { expect, test } from "@playwright/test";
import { fixtureFiles, launchApp, openMediaViaDialog, waitForPreview } from "./helpers";

async function currentTime(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => {
    const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
    return media.currentTime;
  });
}

test("steps by frame, plays from In, loops the selection, and disables the stop setting while looping", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video);
    await waitForPreview(page);

    await page.getByTestId("in-field").fill("00:01.000");
    await page.getByTestId("in-field").press("Enter");
    await page.getByTestId("out-field").fill("00:02.000");
    await page.getByTestId("out-field").press("Enter");
    await expect(page.getByTestId("play-from-in")).toBeEnabled();
    await expect(page.getByTestId("loop-selection")).toBeEnabled();

    await page.keyboard.press("Alt+ArrowRight");
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return Math.abs(media.currentTime - 1 / 30) < 0.006;
    });
    await page.getByTestId("frame-step-forward").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return Math.abs(media.currentTime - 2 / 30) < 0.006;
    });
    await page.getByTestId("frame-step-back").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return Math.abs(media.currentTime - 1 / 30) < 0.006;
    });

    await page.getByTestId("play-from-in").click();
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
    expect(await currentTime(page)).toBeCloseTo(2, 2);

    await page.getByTestId("loop-selection").click();
    await expect(page.getByTestId("loop-selection")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("stop-at-selection-end")).toBeDisabled();

    await page.getByTestId("play-from-in").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return !media.paused && media.currentTime > 1.3;
    });
    await page.waitForFunction(
      () => {
        const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
        return !media.paused && media.currentTime < 1.25;
      },
      undefined,
      { timeout: 5_000 },
    );

    await page.getByTestId("play-toggle").click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return media.paused;
    });
    await page.getByTestId("loop-selection").click();
    await expect(page.getByTestId("loop-selection")).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("stop-at-selection-end")).toBeEnabled();
  } finally {
    await handle.close();
  }
});

test("loops a selection whose Out point is the end of the media file", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video);
    await waitForPreview(page);

    await page.getByTestId("in-field").fill("00:07.000");
    await page.getByTestId("in-field").press("Enter");
    await page.getByTestId("out-field").fill("00:08.000");
    await page.getByTestId("out-field").press("Enter");
    await page.getByTestId("loop-selection").click();
    await page.getByTestId("play-from-in").click();

    await page.waitForFunction(() => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
      return !media.paused && media.currentTime > 7.3;
    });
    await page.waitForFunction(
      () => {
        const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement;
        return !media.paused && media.currentTime < 7.25;
      },
      undefined,
      { timeout: 5_000 },
    );
  } finally {
    await handle.close();
  }
});
