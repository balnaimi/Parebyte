import { expect, test } from "@playwright/test";
import { promises as fs } from "node:fs";
import path from "node:path";
import { launchApp, readLocaleMessages } from "./helpers";

test("starts in English, switches to Arabic, toggles theme, and closes the user guide with Escape", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    const english = await readLocaleMessages("en");
    const arabic = await readLocaleMessages("ar");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("heading", { name: String(english.messages.empty && (english.messages.empty as Record<string, unknown>).title) })).toBeVisible();

    await page.getByTestId("theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect
      .poll(async () => JSON.parse(await fs.readFile(handle.settingsFile, "utf8")) as { theme?: string }, { timeout: 5000 })
      .toMatchObject({ theme: "light" });

    await page.getByTestId("language-button").click();
    await page.locator('[data-locale="ar"]').click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const arabicEmpty = arabic.messages.empty as Record<string, unknown>;
    await expect(page.getByRole("heading", { name: String(arabicEmpty.title) })).toBeVisible();

    await page.getByTestId("guide-button").click();
    await expect(page.getByTestId("guide-modal")).toBeVisible();
    const arabicGuide = arabic.messages.guide as Record<string, unknown>;
    await expect(page.getByTestId("guide-modal").getByRole("heading", { name: String(arabicGuide.title) })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("guide-modal")).toHaveCount(0);

    await expect
      .poll(async () => JSON.parse(await fs.readFile(handle.settingsFile, "utf8")) as { locale?: string }, { timeout: 5000 })
      .toMatchObject({ locale: "ar" });
  } finally {
    await handle.close();
  }
});

test("shows a localized error for an unsupported file", async () => {
  const handle = await launchApp();
  const { page } = handle;
  try {
    const english = await readLocaleMessages("en");
    const badFile = path.join(handle.tempRoot, "notes.txt");
    await fs.writeFile(badFile, "not media", "utf8");
    await handle.app.evaluate(({ dialog }, filePath) => {
      (dialog as unknown as { showOpenDialog: (...args: unknown[]) => Promise<unknown> }).showOpenDialog = async () => ({
        canceled: false,
        filePaths: [filePath],
      });
    }, badFile);
    await page.getByTestId("empty-open").click();
    const errors = english.messages.errors as Record<string, unknown>;
    await expect(page.locator(".toast-error").filter({ hasText: String(errors.unsupportedFormat) })).toBeVisible();
    await expect(page.getByTestId("empty-state")).toBeVisible();
  } finally {
    await handle.close();
  }
});
