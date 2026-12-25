import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SavedSession } from "../../src/shared/types";
import { LastSessionStore, normalizeSavedSession } from "../../src/main/lastSession";

const sample: SavedSession = {
  mediaPath: "/media/demo.mp4",
  clips: [
    { id: "clip-1", name: "Intro", start: 1, end: 2.5 },
    { id: "clip-2", name: "Outro", start: 6, end: 8 },
  ],
  removals: [{ id: "remove-1", start: 3, end: 4 }],
  selectionStart: 5,
  selectionEnd: 6.5,
  activeTab: "removals",
  clipName: "Take",
};

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(tmpdir(), "parebyte-session-"));
}

describe("last workspace session store", () => {
  it("saves and reloads a complete workspace snapshot", async () => {
    const dir = await tempDir();
    try {
      const store = new LastSessionStore(dir);
      await store.save(sample);
      expect(await store.load()).toEqual(sample);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("returns null for missing or malformed files", async () => {
    const dir = await tempDir();
    try {
      const store = new LastSessionStore(dir);
      expect(await store.load()).toBeNull();
      await fs.writeFile(path.join(dir, "session.json"), "{not-json", "utf8");
      expect(await store.load()).toBeNull();
      await fs.writeFile(path.join(dir, "session.json"), JSON.stringify({ mediaPath: "" }), "utf8");
      expect(await store.load()).toBeNull();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects malformed snapshots before writing", async () => {
    const dir = await tempDir();
    try {
      const store = new LastSessionStore(dir);
      await expect(
        store.save({
          ...sample,
          clips: [{ id: "bad", name: "Broken", start: 5, end: 2 }],
        }),
      ).rejects.toMatchObject({ code: "invalidRequest" });
      expect(await store.load()).toBeNull();
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });


  it("also supports a synchronous save for closing the window", async () => {
    const dir = await tempDir();
    try {
      const store = new LastSessionStore(dir);
      expect(store.saveSync(sample)).toBe(true);
      expect(await store.load()).toEqual(sample);
      expect(store.saveSync({ ...sample, mediaPath: "" })).toBe(false);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("accepts an empty workspace snapshot", async () => {
    const dir = await tempDir();
    try {
      const empty: SavedSession = {
        mediaPath: "/media/demo.mp4",
        clips: [],
        removals: [],
        selectionStart: null,
        selectionEnd: null,
        activeTab: "clips",
        clipName: "",
      };
      expect(normalizeSavedSession(empty)).toEqual(empty);
      const store = new LastSessionStore(dir);
      await store.save(empty);
      expect(await store.load()).toEqual(empty);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
