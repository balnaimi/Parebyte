import { promises as fs } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();

async function readJson(file: string): Promise<any> {
  return JSON.parse(await fs.readFile(path.join(root, file), "utf8"));
}

describe("project license", () => {
  it("declares GPL-3.0-or-later in package metadata and ships the GPLv3 text", async () => {
    const pkg = await readJson("package.json");
    const lock = await readJson("package-lock.json");
    expect(pkg.license).toBe("GPL-3.0-or-later");
    expect(lock.packages[""].license).toBe("GPL-3.0-or-later");

    const license = await fs.readFile(path.join(root, "LICENSE"), "utf8");
    expect(license.trimStart().startsWith("GNU GENERAL PUBLIC LICENSE")).toBe(true);
    expect(license).toContain("Version 3, 29 June 2007");
    expect(license).toContain("How to Apply These Terms to Your New Programs");
    expect(license).not.toContain("Permission is hereby granted, free of charge");

    const readme = await fs.readFile(path.join(root, "README.md"), "utf8");
    expect(readme).toContain("GPL-3.0-or-later");
  });

  it("states the GPL in site, guide, and third-party notice text", async () => {
    for (const code of ["en", "ar"]) {
      const site = await readJson(`docs/locales/${code}.json`);
      const app = await readJson(`resources/locales/${code}.json`);
      expect(site.messages.download.license).toContain("GPL-3.0-or-later");
      expect(app.messages.guide.start.credits).toContain("GPL-3.0-or-later");
    }
    const html = await fs.readFile(path.join(root, "docs/index.html"), "utf8");
    expect(html).toContain("GPL-3.0-or-later licensed");
    const notices = await fs.readFile(path.join(root, "resources/licenses/THIRD_PARTY_NOTICES.md"), "utf8");
    expect(notices).toContain("GPL-3.0-or-later");
    expect(notices).not.toContain("application code is licensed under the MIT License");
  });
});
