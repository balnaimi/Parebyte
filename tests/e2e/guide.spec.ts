import { expect, test } from "@playwright/test";
import { launchApp, readLocaleMessages } from "./helpers";

test("opens the user guide from the empty screen, navigates all sections, and reopens it with F1", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    const english = await readLocaleMessages("en");
    const guide = english.messages.guide as Record<string, any>;
    const sectionIds = [
      "start",
      "workspace",
      "selection",
      "lists",
      "export",
      "session",
      "updates",
      "shortcuts",
      "troubleshooting",
    ] as const;
    const headings: Record<string, string> = {
      start: String(guide.start.heading),
      workspace: String(guide.workspace.heading),
      selection: String(guide.selection.heading),
      lists: String(guide.lists.heading),
      export: String(guide.export.heading),
      session: String(guide.session.heading),
      updates: String(guide.updates.heading),
      shortcuts: String(guide.shortcuts.heading),
      troubleshooting: String(guide.troubleshooting.heading),
    };

    await expect(page.getByTestId("empty-guide")).toBeVisible();
    await page.getByTestId("empty-guide").click();
    const modal = page.getByTestId("guide-modal");
    await expect(modal).toBeVisible();
    await expect(modal.getByRole("heading", { name: String(guide.title) })).toBeVisible();
    await expect(page.getByTestId("guide-section-heading")).toHaveText(headings.start);

    for (const id of sectionIds.slice(1)) {
      await page.getByTestId(`guide-nav-${id}`).click();
      await expect(page.getByTestId("guide-section-heading")).toHaveText(headings[id]);
      await expect(modal).toContainText(String(guide.nav[id]));
    }

    await page.getByTestId("guide-nav-start").click();
    await expect(page.getByTestId("guide-section-heading")).toHaveText(headings.start);
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);

    await page.keyboard.press("F1");
    await expect(modal).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
  } finally {
    await handle.close();
  }
});
