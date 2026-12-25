import { promises as fs, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ClipSegment, RangeTab, RemovalSegment, SavedSession } from "../shared/types";
import { AppError } from "./errors";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isRangeEndpoint(value: unknown): value is number | null {
  return value === null || (isFiniteNumber(value) && value >= 0);
}

function isClipSegment(value: unknown): value is ClipSegment {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    typeof value.name === "string" &&
    isFiniteNumber(value.start) &&
    isFiniteNumber(value.end) &&
    value.start >= 0 &&
    value.end >= value.start
  );
}

function isRemovalSegment(value: unknown): value is RemovalSegment {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    value.id.length > 0 &&
    isFiniteNumber(value.start) &&
    isFiniteNumber(value.end) &&
    value.start >= 0 &&
    value.end >= value.start
  );
}

function isRangeTab(value: unknown): value is RangeTab {
  return value === "clips" || value === "removals";
}

export function normalizeSavedSession(input: unknown): SavedSession | null {
  if (!isRecord(input)) return null;
  const { mediaPath, clips, removals, selectionStart, selectionEnd, activeTab, clipName } = input;
  if (typeof mediaPath !== "string" || mediaPath.length === 0) return null;
  if (!Array.isArray(clips) || !clips.every(isClipSegment)) return null;
  if (!Array.isArray(removals) || !removals.every(isRemovalSegment)) return null;
  if (!isRangeEndpoint(selectionStart) || !isRangeEndpoint(selectionEnd)) return null;
  if (!isRangeTab(activeTab)) return null;
  if (typeof clipName !== "string") return null;

  return {
    mediaPath,
    clips: clips.map((clip) => ({ ...clip })),
    removals: removals.map((removal) => ({ ...removal })),
    selectionStart,
    selectionEnd,
    activeTab,
    clipName,
  };
}

export class LastSessionStore {
  private readonly filePath: string;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, "session.json");
  }

  async load(): Promise<SavedSession | null> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      return normalizeSavedSession(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async save(session: unknown): Promise<void> {
    const normalized = normalizeSavedSession(session);
    if (!normalized) throw new AppError("invalidRequest", "Invalid workspace session");
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    await fs.writeFile(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
    await fs.rename(tempPath, this.filePath);
  }

  saveSync(session: unknown): boolean {
    const normalized = normalizeSavedSession(session);
    if (!normalized) return false;
    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tempPath = `${this.filePath}.${process.pid}.sync.tmp`;
      writeFileSync(tempPath, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
      renameSync(tempPath, this.filePath);
      return true;
    } catch {
      return false;
    }
  }
}
