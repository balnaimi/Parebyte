import { expect, test } from "@playwright/test";
import {
  addClipThroughFields,
  fixtureFiles,
  launchApp,
  openMediaViaDialog,
  waitForPreview,
} from "./helpers";

test("undoes and redoes clip creation, renaming, and deletion from the header and keyboard", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    await openMediaViaDialog(page, handle, fixtureFiles.video);
    await waitForPreview(page);
    await expect(page.getByTestId("undo-button")).toBeDisabled();
    await expect(page.getByTestId("redo-button")).toBeDisabled();

    await addClipThroughFields(page, { start: "00:02.000", end: "00:04.000", name: "Intro" });
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");
    await expect(page.getByTestId("undo-button")).toBeEnabled();

    await page.keyboard.press("Control+z");
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("0");
    await expect(page.getByTestId("redo-button")).toBeEnabled();

    await page.getByTestId("redo-button").click();
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");

    const rename = page.locator(".rename-input").first();
    await rename.fill("Renamed");
    await page.getByTestId("undo-button").click();
    await expect(rename).toHaveValue("Intro");

    await page.getByTestId("redo-button").click();
    await expect(rename).toHaveValue("Renamed");

    await page.locator(".range-item .item-actions button").last().click();
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("0");
    await page.getByTestId("undo-button").click();
    await expect(page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");
    await expect(page.locator(".rename-input").first()).toHaveValue("Renamed");
  } finally {
    await handle.close();
  }
});
