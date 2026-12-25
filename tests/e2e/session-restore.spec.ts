import { expect, test } from "@playwright/test";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  addClipThroughFields,
  addRemovalThroughFields,
  fixtureFiles,
  launchApp,
  openMediaViaDialog,
  waitForPreview,
  type AppHandle,
} from "./helpers";

test("saves the workspace, restores it after relaunch, and keeps clips, removals, selection, and the active tab", async () => {
  const profileRoot = await fs.mkdtemp(path.join(tmpdir(), "parebyte-session-e2e-"));
  let handle: AppHandle | null = null;
  try {
    handle = await launchApp({ profileRoot });
    await openMediaViaDialog(handle.page, handle, fixtureFiles.video);
    await waitForPreview(handle.page);

    await addClipThroughFields(handle.page, { start: "00:02.000", end: "00:04.000", name: "Saved clip" });
    await addRemovalThroughFields(handle.page, { start: "00:04.000", end: "00:05.000" });
    await handle.page.getByTestId("in-field").fill("00:01.000");
    await handle.page.getByTestId("in-field").press("Enter");
    await handle.page.getByTestId("out-field").fill("00:02.000");
    await handle.page.getByTestId("out-field").press("Enter");
    await handle.page.getByTestId("clip-name").fill("Draft title");

    await expect
      .poll(async () => {
        try {
          const raw = await fs.readFile(handle!.sessionFile, "utf8");
          const session = JSON.parse(raw) as {
            clips: unknown[];
            removals: unknown[];
            activeTab: string;
            clipName: string;
            selectionStart: number | null;
            selectionEnd: number | null;
          };
          return {
            clips: session.clips.length,
            removals: session.removals.length,
            activeTab: session.activeTab,
            clipName: session.clipName,
            selectionStart: session.selectionStart,
            selectionEnd: session.selectionEnd,
          };
        } catch {
          return null;
        }
      })
      .toEqual({
        clips: 1,
        removals: 1,
        activeTab: "removals",
        clipName: "Draft title",
        selectionStart: 1,
        selectionEnd: 2,
      });

    await handle.page.getByTestId("clip-name").fill("Last edit");
    await handle.close();
    handle = null;

    handle = await launchApp({ profileRoot });
    await waitForPreview(handle.page);
    await expect(handle.page.getByTestId("workspace")).toBeVisible();
    await expect(handle.page.locator(".toast-message")).toContainText("Previous session restored.");
    await expect(handle.page.locator('[data-testid="clips-tab"] .count-badge')).toHaveText("1");
    await expect(handle.page.locator('[data-testid="removals-tab"] .count-badge')).toHaveText("1");
    await expect(handle.page.getByTestId("range-panel-removals")).toBeVisible();
    await expect(handle.page.getByTestId("in-field")).toHaveValue("00:01.000");
    await expect(handle.page.getByTestId("out-field")).toHaveValue("00:02.000");
    await expect(handle.page.getByTestId("clip-name")).toHaveValue("Last edit");

    await handle.page.getByTestId("clips-tab").click();
    await expect(handle.page.locator(".rename-input").first()).toHaveValue("Saved clip");
  } finally {
    if (handle) await handle.close();
    await fs.rm(profileRoot, { recursive: true, force: true });
  }
});
