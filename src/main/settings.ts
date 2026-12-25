import { promises as fs } from "node:fs";
import path from "node:path";
import type { Settings, ThemeName } from "../shared/types";

export const DEFAULT_SETTINGS: Settings = {
  locale: "en",
  theme: "dark",
  stopAtSelectionEnd: true,
};

function normalizeSettings(input: unknown): Settings {
  const value = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const locale =
    typeof value.locale === "string" && /^[a-zA-Z0-9-]{2,16}$/.test(value.locale)
      ? value.locale
      : DEFAULT_SETTINGS.locale;
  const theme: ThemeName = value.theme === "light" ? "light" : "dark";
  const stopAtSelectionEnd = value.stopAtSelectionEnd !== false;
  return { locale, theme, stopAtSelectionEnd };
}

export class SettingsStore {
  private settings: Settings = { ...DEFAULT_SETTINGS };
  private readonly filePath: string;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, "settings.json");
  }

  async load(): Promise<Settings> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      this.settings = normalizeSettings(JSON.parse(raw));
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
    }
    return this.get();
  }

  get(): Settings {
    return { ...this.settings };
  }

  async update(patch: Partial<Settings>): Promise<Settings> {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    try {
      await fs.mkdir(path.dirname(this.filePath), { recursive: true });
      const tempPath = `${this.filePath}.${process.pid}.tmp`;
      await fs.writeFile(tempPath, `${JSON.stringify(this.settings, null, 2)}\n`, "utf8");
      await fs.rename(tempPath, this.filePath);
    } catch (error) {
      console.warn("Could not persist settings:", error);
    }
    return this.get();
  }
}
