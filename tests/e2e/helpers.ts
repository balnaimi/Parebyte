import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { MessageTree, Settings } from "../../src/shared/types";

export const projectRoot = process.cwd();
export const fixturesDir = path.join(projectRoot, ".test-artifacts", "fixtures");
export const fixtureFiles = {
  video: path.join(fixturesDir, "video.mp4"),
  videoMkv: path.join(fixturesDir, "video.mkv"),
  videoWebm: path.join(fixturesDir, "video.webm"),
  longVideo: path.join(fixturesDir, "long-video.mp4"),
  audioWav: path.join(fixturesDir, "audio.wav"),
  audioFlac: path.join(fixturesDir, "audio.flac"),
};

export interface AppHandle {
  app: ElectronApplication;
  page: Page;
  tempRoot: string;
  configRoot: string;
  userDataDir: string;
  settingsFile: string;
  sessionFile: string;
  close: () => Promise<void>;
}

export interface LaunchOptions {
  settings?: Partial<Settings>;
  locale?: "en" | "ar";
  /** Reuse an existing profile directory so a test can relaunch the app. */
  profileRoot?: string;
  /** Additional environment variables for a test-specific app instance. */
  env?: Record<string, string>;
}

export async function launchApp(options: LaunchOptions = {}): Promise<AppHandle> {
  const ownsTempRoot = !options.profileRoot;
  const tempRoot = options.profileRoot ?? (await fs.mkdtemp(path.join(tmpdir(), "parebyte-e2e-")));
  const configRoot = path.join(tempRoot, "config");
  const cacheRoot = path.join(tempRoot, "cache");
  const userDataDir = path.join(configRoot, "Parebyte");
  const settingsFile = path.join(userDataDir, "settings.json");
  const sessionFile = path.join(userDataDir, "session.json");
  await fs.mkdir(userDataDir, { recursive: true });
  await fs.mkdir(cacheRoot, { recursive: true });
  const settings: Settings = {
    locale: options.locale ?? "en",
    theme: "dark",
    stopAtSelectionEnd: true,
    ...options.settings,
  };
  if (options.settings || options.locale) {
    await fs.writeFile(settingsFile, JSON.stringify(settings), "utf8");
  }

  const env = {
    ...process.env,
    XDG_CONFIG_HOME: configRoot,
    XDG_CACHE_HOME: cacheRoot,
    ...options.env,
  };
  const app = await electron.launch({
    args: [".", "--ozone-platform=x11", "--disable-gpu"],
    cwd: projectRoot,
    env,
    timeout: 60_000,
  });
  const page = await app.firstWindow({ timeout: 60_000 });
  page.on("pageerror", (error) => console.error("[renderer error]", error.message));
  await page.waitForSelector('[data-testid="empty-state"], [data-testid="workspace"]');
  return {
    app,
    page,
    tempRoot,
    configRoot,
    userDataDir,
    settingsFile,
    sessionFile,
    close: async () => {
      await app.close();
      if (ownsTempRoot) await fs.rm(tempRoot, { recursive: true, force: true });
    },
  };
}

export interface DialogStubConfig {
  mediaPath?: string;
  outputDir?: string;
  failOpen?: boolean;
}

export async function stubDialogs(app: ElectronApplication, config: DialogStubConfig): Promise<void> {
  await app.evaluate(({ dialog }, stub) => {
    (dialog as unknown as { showOpenDialog: (...args: unknown[]) => Promise<unknown> }).showOpenDialog = async (...args: unknown[]) => {
      const options = args.find(
        (value) => typeof value === "object" && value !== null && Array.isArray((value as { properties?: unknown }).properties),
      ) as { properties?: string[] } | undefined;
      if (options?.properties?.includes("openDirectory")) {
        return { canceled: false, filePaths: [stub.outputDir ?? ""] };
      }
      if (stub.failOpen) {
        return { canceled: false, filePaths: [stub.mediaPath ?? ""] };
      }
      return { canceled: false, filePaths: stub.mediaPath ? [stub.mediaPath] : [] };
    };
  }, config);
}

export async function waitForPreview(page: Page, timeout = 60_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const media = document.querySelector('[data-testid="media-element"]') as HTMLVideoElement | null;
      const loading = document.querySelector(".stage-overlay");
      return Boolean(media && media.readyState >= 2 && !media.error && !loading);
    },
    undefined,
    { timeout },
  );
}

export async function waitForWaveform(page: Page, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    () => document.querySelectorAll(".timeline-status-loading").length === 0,
    undefined,
    { timeout },
  );
}

export async function addClipThroughFields(
  page: Page,
  range: { start: string; end: string; name?: string },
): Promise<void> {
  await page.getByTestId("in-field").fill(range.start);
  await page.getByTestId("in-field").press("Enter");
  await page.getByTestId("out-field").fill(range.end);
  await page.getByTestId("out-field").press("Enter");
  if (range.name) await page.getByTestId("clip-name").fill(range.name);
  await expect(page.getByTestId("add-clip")).toBeEnabled();
  await page.getByTestId("add-clip").click();
}

export async function addRemovalThroughFields(
  page: Page,
  range: { start: string; end: string },
): Promise<void> {
  await page.getByTestId("in-field").fill(range.start);
  await page.getByTestId("in-field").press("Enter");
  await page.getByTestId("out-field").fill(range.end);
  await page.getByTestId("out-field").press("Enter");
  await expect(page.getByTestId("add-removal")).toBeEnabled();
  await page.getByTestId("add-removal").click();
}

export async function openMediaViaDialog(page: Page, handle: AppHandle, mediaPath: string, outputDir?: string): Promise<void> {
  await stubDialogs(handle.app, { mediaPath, outputDir });
  await page.getByTestId("empty-open").click();
  await page.waitForSelector('[data-testid="workspace"]');
}

export async function readLocaleMessages(code: "en" | "ar"): Promise<{ meta: { name: string; direction: string }; messages: MessageTree }> {
  const raw = await fs.readFile(path.join(projectRoot, "resources", "locales", `${code}.json`), "utf8");
  return JSON.parse(raw) as { meta: { name: string; direction: string }; messages: MessageTree };
}
