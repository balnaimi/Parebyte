import { describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

const root = process.cwd();
const ignoredDirectories = new Set([
  "node_modules",
  "dist",
  "dist-electron",
  "release",
  "test-results",
  "playwright-report",
  "coverage",
  ".git",
]);
const ignoredPrefixes = [".scratch", ".test-", ".cache", ".npm-", ".electron-cache", ".config"];
const textExtensions = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".css",
  ".html",
  ".json",
  ".md",
  ".yml",
  ".yaml",
  ".svg",
  ".txt",
]);
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

async function walk(directory: string, files: string[] = []): Promise<string[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    const relative = path.relative(root, fullPath).replaceAll(path.sep, "/");
    if (entry.isDirectory()) {
      if (ignoredDirectories.has(entry.name) || ignoredPrefixes.some((prefix) => entry.name.startsWith(prefix))) continue;
      await walk(fullPath, files);
    } else if (
      textExtensions.has(path.extname(entry.name).toLowerCase()) &&
      !/(^|\/)locales\/ar\.json$/.test(relative)
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("Arabic text containment", () => {
  it("appears only in the Arabic localization files", async () => {
    const files = await walk(root);
    const offenders: string[] = [];
    for (const file of files) {
      let content: string;
      try {
        content = await fs.readFile(file, "utf8");
      } catch {
        continue;
      }
      if (ARABIC.test(content)) offenders.push(path.relative(root, file));
    }
    expect(offenders).toEqual([]);
  });

  it("keeps the Arabic translation files real and non-empty", async () => {
    for (const relative of ["resources/locales/ar.json", "docs/locales/ar.json"]) {
      const content = await fs.readFile(path.join(root, relative), "utf8");
      const parsed = JSON.parse(content) as {
        meta?: { code?: string; direction?: string };
        messages?: Record<string, unknown>;
      };
      expect(parsed.meta).toMatchObject({ code: "ar", direction: "rtl" });
      expect(ARABIC.test(content)).toBe(true);
    }
  });
});
