import { promises as fs } from "node:fs";
import path from "node:path";
import type { LocaleBundle, LocaleMeta, MessageTree } from "../shared/types";

const LOCALE_CODE_PATTERN = /^[a-zA-Z0-9-]{2,16}$/;

function normaliseMeta(value: unknown, fallbackCode: string): LocaleMeta | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const code =
    typeof record.code === "string" && LOCALE_CODE_PATTERN.test(record.code)
      ? record.code
      : fallbackCode;
  if (typeof record.name !== "string" || !record.name.trim()) return null;
  const direction = record.direction === "rtl" ? "rtl" : "ltr";
  return { code, name: record.name.trim(), direction };
}

function isMessageTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class LocaleStore {
  constructor(private readonly directory: string) {}

  async list(): Promise<LocaleMeta[]> {
    let entries: string[] = [];
    try {
      entries = await fs.readdir(this.directory);
    } catch {
      return [];
    }
    const locales: LocaleMeta[] = [];
    for (const entry of entries) {
      if (!entry.toLowerCase().endsWith(".json")) continue;
      const code = entry.slice(0, -5);
      if (!LOCALE_CODE_PATTERN.test(code)) continue;
      try {
        const raw = await fs.readFile(path.join(this.directory, entry), "utf8");
        const parsed = JSON.parse(raw) as { meta?: unknown };
        const meta = normaliseMeta(parsed.meta, code);
        if (meta) locales.push(meta);
      } catch (error) {
        console.warn(`Skipping invalid locale file ${entry}:`, error);
      }
    }
    locales.sort((a, b) => {
      if (a.code === "en") return -1;
      if (b.code === "en") return 1;
      return a.code.localeCompare(b.code);
    });
    return locales;
  }

  async get(code: string): Promise<LocaleBundle> {
    const safeCode = LOCALE_CODE_PATTERN.test(code) ? code : "en";
    let effectiveCode = safeCode;
    let raw: string;
    try {
      raw = await fs.readFile(path.join(this.directory, `${safeCode}.json`), "utf8");
    } catch {
      effectiveCode = "en";
      raw = await fs.readFile(path.join(this.directory, "en.json"), "utf8");
    }
    let parsed: { meta?: unknown; messages?: unknown };
    try {
      parsed = JSON.parse(raw) as { meta?: unknown; messages?: unknown };
    } catch (error) {
      throw new Error(`Invalid locale file for ${effectiveCode}: ${String(error)}`);
    }
    const meta = normaliseMeta(parsed.meta, effectiveCode);
    if (!meta || !isMessageTree(parsed.messages)) {
      throw new Error(`Invalid locale structure for ${effectiveCode}`);
    }
    return { meta, messages: parsed.messages };
  }
}
