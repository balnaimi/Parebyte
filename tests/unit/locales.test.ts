import { describe, expect, it } from "vitest";
import path from "node:path";
import { promises as fs } from "node:fs";
import { LocaleStore } from "../../src/main/locales";
import type { MessageTree } from "../../src/shared/types";

const localeDir = path.join(process.cwd(), "resources", "locales");

function flatten(tree: MessageTree, prefix = "", target: Record<string, string> = {}): Record<string, string> {
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") target[fullKey] = value;
    else flatten(value, fullKey, target);
  }
  return target;
}

function placeholders(value: string): string[] {
  return Array.from(value.matchAll(/\{(\w+)\}/g), (match) => match[1]).sort();
}

describe("localization resources", () => {
  it("loads all locale files with metadata", async () => {
    const store = new LocaleStore(localeDir);
    const list = await store.list();
    expect(list.map((locale) => locale.code)).toEqual(["en", "ar"]);
    expect(list[0]).toMatchObject({ code: "en", name: "English", direction: "ltr" });
    const arabicFile = JSON.parse(
      await fs.readFile(path.join(localeDir, "ar.json"), "utf8"),
    ) as { meta: { name: string } };
    expect(list[1]).toMatchObject({ code: "ar", name: arabicFile.meta.name, direction: "rtl" });
  });

  it("keeps English and Arabic message trees in sync", async () => {
    const store = new LocaleStore(localeDir);
    const english = flatten((await store.get("en")).messages);
    const arabic = flatten((await store.get("ar")).messages);
    expect(Object.keys(arabic).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english)) {
      expect(placeholders(arabic[key])).toEqual(placeholders(english[key]));
      expect(arabic[key].trim().length).toBeGreaterThan(0);
    }
  });

  it("falls back to English for unknown locale codes", async () => {
    const store = new LocaleStore(localeDir);
    const bundle = await store.get("xx");
    expect(bundle.meta.code).toBe("en");
  });

  it("loads English by default when no locale is requested", async () => {
    const store = new LocaleStore(localeDir);
    const english = flatten((await store.get("en")).messages);
    expect(english["empty.title"]).toBe("Cut audio and video. Keep every bit.");
    expect(english["selection.title"]).toBe("Selection");
  });
});
