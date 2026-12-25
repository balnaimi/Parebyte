import { describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";

interface SiteBundle {
  meta: { code?: string; name?: string; direction?: string; title?: string; description?: string };
  messages: Record<string, unknown>;
}

const docs = path.join(process.cwd(), "docs");

function flatten(tree: Record<string, unknown>, prefix = "", target: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") target[fullKey] = value;
    else if (value && typeof value === "object") flatten(value as Record<string, unknown>, fullKey, target);
  }
  return target;
}

function placeholders(value: string): string[] {
  return Array.from(value.matchAll(/\{(\w+)\}/g), (match) => match[1]).sort();
}

async function loadBundle(code: "en" | "ar"): Promise<SiteBundle> {
  return JSON.parse(await fs.readFile(path.join(docs, "locales", `${code}.json`), "utf8")) as SiteBundle;
}

describe("website localization", () => {
  it("keeps the English and Arabic site dictionaries in sync", async () => {
    const english = await loadBundle("en");
    const arabic = await loadBundle("ar");
    const englishMessages = flatten(english.messages);
    const arabicMessages = flatten(arabic.messages);
    expect(Object.keys(arabicMessages).sort()).toEqual(Object.keys(englishMessages).sort());
    for (const key of Object.keys(englishMessages)) {
      expect(placeholders(arabicMessages[key])).toEqual(placeholders(englishMessages[key]));
      expect(arabicMessages[key].trim().length).toBeGreaterThan(0);
    }
    expect(english.meta).toMatchObject({ code: "en", direction: "ltr" });
    expect(arabic.meta).toMatchObject({ code: "ar", direction: "rtl" });
    expect(english.meta.title).toBeTruthy();
    expect(english.meta.description).toBeTruthy();
    expect(arabic.meta.title).toBeTruthy();
    expect(arabic.meta.description).toBeTruthy();
  });

  it("defines every translation key used by the landing page", async () => {
    const html = await fs.readFile(path.join(docs, "index.html"), "utf8");
    const englishMessages = flatten((await loadBundle("en")).messages);
    const arabicMessages = flatten((await loadBundle("ar")).messages);
    const used = new Set(
      Array.from(html.matchAll(/data-i18n(?:-alt|-aria|-title)?="([^"]+)"/g), (match) => match[1]),
    );
    expect(used.size).toBeGreaterThan(40);
    for (const key of used) {
      expect(englishMessages[key], `missing English site message: ${key}`).toBeTruthy();
      expect(arabicMessages[key], `missing Arabic site message: ${key}`).toBeTruthy();
    }
  });

  it("defaults to English and never follows the browser language automatically", async () => {
    const html = await fs.readFile(path.join(docs, "index.html"), "utf8");
    const script = await fs.readFile(path.join(docs, "site.js"), "utf8");
    expect(html).toMatch(/<html lang="en" dir="ltr">/);
    expect(html).toContain('id="language-toggle"');
    expect(html).toContain('id="language-toggle-label"');
    expect(script).toContain('DEFAULT_LOCALE = "en"');
    expect(script).not.toMatch(/navigator\.language/);
  });
});
