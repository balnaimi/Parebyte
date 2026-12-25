import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { fixtureFiles, launchApp, waitForPreview, waitForWaveform } from "./helpers";

test("opens dropped media and shows the drop overlay", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    const media = fixtureFiles.video;
    const client = await page.context().newCDPSession(page);
    const dragData = {
      items: [
        { mimeType: "text/uri-list", data: pathToFileURL(media).href },
        { mimeType: "text/plain", data: media },
      ],
      files: [media],
      dragOperationsMask: 1,
    };
    await client.send("Input.dispatchDragEvent", { type: "dragEnter", x: 640, y: 380, data: dragData });
    await client.send("Input.dispatchDragEvent", { type: "dragOver", x: 640, y: 380, data: dragData });
    await expect(page.locator(".drop-overlay")).toBeVisible();
    await client.send("Input.dispatchDragEvent", { type: "drop", x: 640, y: 380, data: dragData });
    await expect(page.locator(".drop-overlay")).toHaveCount(0);
    await page.waitForSelector('[data-testid="workspace"]');
    await waitForPreview(page);
    await waitForWaveform(page);
    await expect(page.locator(".media-file-name")).toHaveText("video.mp4");
  } finally {
    await handle.close();
  }
});
