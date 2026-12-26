import { promises as fs } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

async function read(file: string): Promise<string> {
  return fs.readFile(path.join(root, file), "utf8");
}

describe("desktop-only application", () => {
  it("ships only the Linux desktop AppImage", async () => {
    const pkg = JSON.parse(await read("package.json")) as {
      main: string;
      scripts: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const allDeps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    for (const mobileDependency of [
      "@capacitor/core",
      "@ionic/react",
      "cordova",
      "expo",
      "react-native",
    ]) {
      expect(allDeps[mobileDependency], `${mobileDependency} should not be present`).toBeUndefined();
    }
    expect(pkg.main).toBe("dist-electron/main/main.js");
    expect(pkg.scripts.dist).toContain("--linux AppImage");

    const builder = await read("electron-builder.yml");
    expect(builder).toContain("target: AppImage");
    expect(builder).not.toMatch(/^\s*(android|ios|mac|win|dmg|mas|nsis|msi)\s*:/m);
  });

  it("keeps the renderer at a desktop minimum size", async () => {
    const main = await read("src/main/main.ts");
    expect(main).toMatch(/minWidth:\s*1120/);
    expect(main).toMatch(/minHeight:\s*720/);

    const html = await read("index.html");
    expect(html).not.toContain('name="viewport"');

    const stylesDir = path.join(root, "src/renderer/styles");
    const cssFiles = (await fs.readdir(stylesDir)).filter((file) => file.endsWith(".css"));
    for (const file of cssFiles) {
      const css = await fs.readFile(path.join(stylesDir, file), "utf8");
      for (const match of css.matchAll(/@media[^{]*\(max-width:\s*(\d+)px\)/g)) {
        const width = Number(match[1]);
        expect(width, `${file} contains a mobile-width breakpoint`).toBeGreaterThanOrEqual(1120);
      }
    }
  });

  it("has no mobile web app entry points", async () => {
    for (const file of ["manifest.webmanifest", "manifest.json", "service-worker.js", "sw.js"]) {
      await expect(fs.access(path.join(root, file))).rejects.toThrow();
    }
  });
});
