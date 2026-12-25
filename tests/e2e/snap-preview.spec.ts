import { expect, test } from "@playwright/test";
import { fixtureFiles, launchApp, openMediaViaDialog, waitForPreview } from "./helpers";

test("previews keyframe-adjusted clip start and removal end before saving", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video);
    await waitForPreview(page);

    await page.getByTestId("in-field").fill("00:02.500");
    await page.getByTestId("in-field").press("Enter");
    await page.getByTestId("out-field").fill("00:04.500");
    await page.getByTestId("out-field").press("Enter");

    const preview = page.getByTestId("selection-snap-preview");
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("Clip starts 00:02.000");
    await expect(preview).toContainText("Removal ends 00:06.000");

    await page.getByTestId("in-field").fill("00:02.000");
    await page.getByTestId("in-field").press("Enter");
    await page.getByTestId("out-field").fill("00:04.000");
    await page.getByTestId("out-field").press("Enter");
    await expect(preview).toHaveCount(0);
  } finally {
    await handle.close();
  }
});
