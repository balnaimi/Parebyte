import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, SettingsStore } from "../../src/main/settings";

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(tmpdir(), "parebyte-settings-"));
}

describe("settings store", () => {
  it("enables the playback stop option by default", async () => {
    const dir = await tempDir();
    try {
      const store = new SettingsStore(dir);
      const settings = await store.load();
      expect(settings).toEqual(DEFAULT_SETTINGS);
      expect(settings.stopAtSelectionEnd).toBe(true);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps the default when older settings files lack the option", async () => {
    const dir = await tempDir();
    try {
      const filePath = path.join(dir, "settings.json");
      await fs.writeFile(filePath, JSON.stringify({ locale: "ar", theme: "light" }), "utf8");
      const store = new SettingsStore(dir);
      expect(await store.load()).toEqual({ locale: "ar", theme: "light", stopAtSelectionEnd: true });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("persists turning the playback stop option off", async () => {
    const dir = await tempDir();
    try {
      const store = new SettingsStore(dir);
      await store.load();
      const saved = await store.update({ stopAtSelectionEnd: false });
      expect(saved.stopAtSelectionEnd).toBe(false);

      const reopened = new SettingsStore(dir);
      expect((await reopened.load()).stopAtSelectionEnd).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
