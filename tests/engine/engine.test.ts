import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { prepareExport, runExport } from "../../src/main/exporter";
import { MediaService } from "../../src/main/mediaService";
import { AppError } from "../../src/main/errors";
import type { EngineConfig } from "../../src/main/probe";
import type { ExportRequest, MediaInfo } from "../../src/shared/types";
import {
  colorAtTime,
  decodeAudioSamples,
  decodeFrameColors,
  ensureFixtures,
  estimateTone,
  ffmpegPath,
  ffprobePath,
  probeDuration,
  probeJson,
  run,
  type Fixtures,
} from "../support/mediaFixtures";

let tempRoot = "";
let fixtures: Fixtures;
let counter = 0;

interface Harness {
  dir: string;
  outDir: string;
  service: MediaService;
  config: EngineConfig;
  previewProgress: number[];
}

function audioToneAt(file: string, samples: Int16Array, seconds: number, expected: number) {
  const tone = estimateTone(samples, seconds);
  expect(Math.abs(tone - expected), `${file} should contain ${expected} Hz near ${seconds}s, found ${tone.toFixed(1)} Hz`).toBeLessThan(expected * 0.09);
}

async function withHarness<T>(name: string, callback: (harness: Harness) => Promise<T>): Promise<T> {
  counter += 1;
  const dir = path.join(tempRoot, "runs", `${String(counter).padStart(2, "0")}-${name}-${randomUUID().slice(0, 8)}`);
  const workRoot = path.join(dir, "work");
  const previewCacheDir = path.join(dir, "previews");
  const outDir = path.join(dir, "out");
  await fs.mkdir(workRoot, { recursive: true });
  await fs.mkdir(previewCacheDir, { recursive: true });
  await fs.mkdir(outDir, { recursive: true });
  const config: EngineConfig = {
    ffmpegPath,
    ffprobePath,
    tempRoot: path.join(dir, "tmp"),
  };
  const previewProgress: number[] = [];
  const service = new MediaService(config, {
    workRoot,
    previewCacheDir,
    onPreviewProgress: (event) => previewProgress.push(event.percent),
  });
  try {
    return await callback({ dir, outDir, service, config, previewProgress });
  } finally {
    await service.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function open(service: MediaService, file: string): Promise<MediaInfo> {
  return service.open(file);
}

function requestFor(media: MediaInfo, outDir: string, overrides: Partial<ExportRequest> = {}): ExportRequest {
  return {
    mediaId: media.id,
    clips: [],
    removals: [],
    outputDir: outDir,
    removalName: "cut-result",
    overwrite: false,
    ...overrides,
  };
}

async function readStreamNames(file: string): Promise<string[]> {
  const probed = await probeJson(file);
  const streams = (probed.streams ?? []) as Array<{ codec_name?: string; codec_type?: string }>;
  return streams.map((stream) => String(stream.codec_name));
}

beforeAll(async () => {
  tempRoot = await fs.mkdtemp(path.join(tmpdir(), "parebyte-engine-"));
  fixtures = await ensureFixtures(path.join(tempRoot, "fixtures"));
});

afterAll(async () => {
  await fs.rm(tempRoot, { recursive: true, force: true });
});

describe("media analysis", () => {
  it("probes streams, finds keyframes, and builds a waveform that survives the whole file", async () => {
    await withHarness("probe", async ({ service }) => {
      const media = await open(service, fixtures.video);
      expect(media.kind).toBe("video");
      expect(media.hasVideo).toBe(true);
      expect(media.hasAudio).toBe(true);
      expect(media.duration).toBeCloseTo(8, 1);
      expect(media.keyframes.slice(0, 4)).toEqual([0, 2, 4, 6]);
      expect(media.needsProxy).toBe(false);
      expect(media.video).toMatchObject({ codec: "h264", width: 320, height: 180 });
      expect(media.audio).toMatchObject({ codec: "aac", sampleRate: 48000 });

      const waveform = await service.extractWaveform(media.id);
      expect(waveform.peaksMin.length).toBeGreaterThan(7000);
      expect(waveform.peaksMax.length).toBe(waveform.peaksMin.length);
      for (const seconds of [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5]) {
        const start = Math.max(0, Math.round((seconds - 0.02) * 1000));
        const end = Math.min(waveform.peaksMax.length, Math.round((seconds + 0.02) * 1000));
        const highs = Array.from(waveform.peaksMax.subarray(start, end));
        const lows = Array.from(waveform.peaksMin.subarray(start, end));
        expect(Math.max(...highs), `waveform should be present near ${seconds}s`).toBeGreaterThan(0.03);
        expect(Math.min(...lows)).toBeLessThan(-0.03);
      }
    });
  });

  it("extracts audio-only waveforms and classifies direct playback", async () => {
    await withHarness("audio-probe", async ({ service }) => {
      const wav = await open(service, fixtures.audioWav);
      expect(wav.kind).toBe("audio");
      expect(wav.hasVideo).toBe(false);
      expect(wav.needsProxy).toBe(false);
      const waveform = await service.extractWaveform(wav.id);
      expect(waveform.peaksMax.length).toBeGreaterThan(7000);

      const opus = await open(service, fixtures.audioOpus);
      expect(opus.needsProxy).toBe(false);
      const flac = await open(service, fixtures.audioFlac);
      expect(flac.isFlacAudio).toBe(true);
    });
  });

  it("exports video with no audio track", async () => {
    await withHarness("silent-video", async ({ service, outDir, config, dir }) => {
      const silentSource = path.join(dir, "silent.mp4");
      const strip = await run(ffmpegPath, ["-v", "error", "-y", "-i", fixtures.video, "-an", "-c", "copy", silentSource]);
      if (strip.code !== 0) throw new Error(strip.stderr);
      const media = await open(service, silentSource);
      expect(media.kind).toBe("video");
      expect(media.hasAudio).toBe(false);
      expect(media.keyframes).toContain(2);
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "silent-clip", name: "silent", start: 2, end: 4.5 }],
          removals: [{ id: "silent-removal", start: 4, end: 6 }],
          removalName: "silent cut",
        }),
      );
      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);
      const clipPath = path.join(outDir, "silent.mp4");
      const cutPath = path.join(outDir, "silent cut.mp4");
      expect(await readStreamNames(clipPath)).toEqual(["h264"]);
      expect(await readStreamNames(cutPath)).toEqual(["h264"]);
      expect(colorAtTime(await decodeFrameColors(clipPath, 10), 0.2)).toBe("lime");
      expect(colorAtTime(await decodeFrameColors(cutPath, 10), 4.4)).toBe("yellow");
    });
  });
});

describe("video export", () => {
  it("exports a named lossless clip and a joined cut-out", async () => {
    await withHarness("video-export", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.video);
      const request = requestFor(media, outDir, {
        clips: [{ id: "clip-1", name: "intro", start: 2, end: 4.5 }],
        removals: [{ id: "remove-1", start: 4, end: 6 }],
        removalName: "clean",
      });
      const prepared = await prepareExport(service.current!, request);
      expect(prepared.plan.outputs.map((output) => output.fileName)).toEqual(["intro.mp4", "clean.mp4"]);

      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);
      expect(result.error).toBeUndefined();
      expect(result.outputs.map((output) => output.fileName).sort()).toEqual(["clean.mp4", "intro.mp4"]);
      for (const output of result.outputs) expect(output.size).toBeGreaterThan(1000);

      const introPath = path.join(outDir, "intro.mp4");
      const cleanPath = path.join(outDir, "clean.mp4");
      expect(await readStreamNames(introPath)).toEqual(["h264", "aac"]);
      expect(await probeDuration(introPath)).toBeGreaterThan(2.4);
      expect(await probeDuration(introPath)).toBeLessThan(2.8);

      const introColors = await decodeFrameColors(introPath, 10);
      expect(colorAtTime(introColors, 0.2)).toBe("lime");
      expect(colorAtTime(introColors, 2.1)).toBe("blue");
      const introAudio = await decodeAudioSamples(introPath);
      audioToneAt(introPath, introAudio, 0.25, 880);
      audioToneAt(introPath, introAudio, 2.1, 1320);

      const cleanColors = await decodeFrameColors(cleanPath, 10);
      expect(colorAtTime(cleanColors, 0.5)).toBe("red");
      expect(colorAtTime(cleanColors, 1.4)).toBe("red");
      expect(colorAtTime(cleanColors, 2.4)).toBe("lime");
      expect(colorAtTime(cleanColors, 3.4)).toBe("lime");
      expect(colorAtTime(cleanColors, 4.4)).toBe("yellow");
      expect(colorAtTime(cleanColors, 5.3)).toBe("yellow");
      // A stream-copy cut can retain up to a couple of boundary frames at a join.
      expect(cleanColors.filter((color) => color === "blue").length).toBeLessThanOrEqual(3);
      expect(await probeDuration(cleanPath)).toBeGreaterThan(5.8);
      expect(await probeDuration(cleanPath)).toBeLessThan(6.3);

      const cleanAudio = await decodeAudioSamples(cleanPath);
      audioToneAt(cleanPath, cleanAudio, 0.5, 440);
      audioToneAt(cleanPath, cleanAudio, 2.5, 880);
      audioToneAt(cleanPath, cleanAudio, 4.5, 1760);
      audioToneAt(cleanPath, cleanAudio, 5.3, 1760);
    });
  });

  it("copies a whole-file clip without re-encoding", async () => {
    await withHarness("whole-copy", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.video);
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "all", name: "everything", start: 0, end: media.duration }],
          removalName: "unused",
        }),
      );
      expect(prepared.plan.outputs).toHaveLength(1);
      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);
      const source = await fs.readFile(fixtures.video);
      const output = await fs.readFile(path.join(outDir, "everything.mp4"));
      expect(createHash("sha256").update(output).digest("hex")).toBe(createHash("sha256").update(source).digest("hex"));
    });
  });

  it("works on Matroska and WebM sources through normalized work copies", async () => {
    await withHarness("mkv-export", async ({ service, outDir, config, previewProgress }) => {
      const media = await open(service, fixtures.videoMkv);
      expect(media.workApplied).toBe(true);
      expect(media.needsProxy).toBe(true);
      expect(media.keyframes.length).toBeGreaterThanOrEqual(4);
      const firstKeyframe = media.keyframes[1];
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "c", name: "mkv clip", start: firstKeyframe, end: firstKeyframe + 2.48 }],
          removals: [{ id: "r", start: media.keyframes[2], end: media.keyframes[3] }],
          removalName: "mkv cut",
        }),
      );
      expect(prepared.plan.outputs.map((output) => output.fileName)).toEqual(["mkv clip.mkv", "mkv cut.mkv"]);
      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);

      const clipColors = await decodeFrameColors(path.join(outDir, "mkv clip.mkv"), 10);
      expect(colorAtTime(clipColors, 0.2)).toBe("lime");
      expect(colorAtTime(clipColors, 2.1)).toBe("blue");
      const cutColors = await decodeFrameColors(path.join(outDir, "mkv cut.mkv"), 10);
      expect(colorAtTime(cutColors, 0.5)).toBe("red");
      expect(colorAtTime(cutColors, 2.5)).toBe("lime");
      expect(colorAtTime(cutColors, 4.5)).toBe("yellow");

      const preview = await service.preparePreview(media.id);
      expect(preview.url).toMatch(/^parebyte:\/\/media\//);
      expect(preview.cached).toBe(false);
      expect(previewProgress.at(-1)).toBe(100);
      const secondPreview = await service.preparePreview(media.id);
      expect(secondPreview.cached).toBe(true);
      expect(secondPreview.url).toMatch(/^parebyte:\/\/media\//);
    });

    await withHarness("webm-export", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.videoWebm);
      expect(media.workApplied).toBe(true);
      expect(media.needsProxy).toBe(false);
      expect(media.keyframes.length).toBeGreaterThanOrEqual(4);
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "w", name: "webm clip", start: media.keyframes[1], end: media.keyframes[1] + 2.48 }],
          removalName: "webm cut",
        }),
      );
      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);
      const outputPath = path.join(outDir, "webm clip.webm");
      const colors = await decodeFrameColors(outputPath, 10);
      expect(colorAtTime(colors, 0.2)).toBe("lime");
      expect(colorAtTime(colors, 2.1)).toBe("blue");
      const streams = await probeJson(outputPath);
      const streamList = (streams.streams ?? []) as Array<{ codec_name?: string }>;
      expect(streamList.map((stream) => stream.codec_name)).toEqual(["vp9", "opus"]);
    });
  });

  it("cuts AVI using frame-scanned keyframes", async () => {
    await withHarness("avi-export", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.videoAvi);
      expect(media.kind).toBe("video");
      expect(media.workApplied).toBe(false);
      expect(media.needsProxy).toBe(true);
      expect(media.keyframes).toHaveLength(4);
      expect(media.keyframes[0]).toBe(0);
      for (let index = 1; index < media.keyframes.length; index += 1) {
        expect(media.keyframes[index]).toBeCloseTo(index * 2, 1);
      }
      const clipStart = media.keyframes[1];
      const removalStart = media.keyframes[2];
      const removalEnd = media.keyframes[3];
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "avi-clip", name: "avi clip", start: clipStart, end: clipStart + 2.48 }],
          removals: [{ id: "avi-removal", start: removalStart, end: removalEnd }],
          removalName: "avi cut",
        }),
      );
      const result = await runExport({ config, session: service.current!, prepared });
      expect(result.success).toBe(true);
      const clipPath = path.join(outDir, "avi clip.avi");
      const cutPath = path.join(outDir, "avi cut.avi");
      expect(await readStreamNames(clipPath)).toEqual(["mpeg4", "mp3"]);
      expect(colorAtTime(await decodeFrameColors(clipPath, 10), 0.2)).toBe("lime");
      expect(colorAtTime(await decodeFrameColors(clipPath, 10), 2.1)).toBe("blue");
      expect(colorAtTime(await decodeFrameColors(cutPath, 10), 2.5)).toBe("lime");
      expect(colorAtTime(await decodeFrameColors(cutPath, 10), 4.4)).toBe("yellow");
    });
  });
});

describe("audio export", () => {
  const formats: Array<{ key: keyof Fixtures; label: string; extension: string }> = [
    { key: "audioWav", label: "wav", extension: ".wav" },
    { key: "audioMp3", label: "mp3", extension: ".mp3" },
    { key: "audioM4a", label: "m4a", extension: ".m4a" },
    { key: "audioFlac", label: "flac", extension: ".flac" },
    { key: "audioOgg", label: "ogg", extension: ".ogg" },
    { key: "audioOpus", label: "opus", extension: ".opus" },
  ];

  for (const format of formats) {
    it(`exports clips and cut-outs for ${format.label}`, async () => {
      await withHarness(`audio-${format.label}`, async ({ service, outDir, config }) => {
        const media = await open(service, fixtures[format.key]);
        expect(media.kind).toBe("audio");
        const prepared = await prepareExport(
          service.current!,
          requestFor(media, outDir, {
            clips: [{ id: "a", name: "first", start: 0, end: 2 }],
            removals: [{ id: "b", start: 2, end: 4 }],
            removalName: "joined",
          }),
        );
        expect(prepared.plan.outputs.map((output) => output.fileName)).toEqual([
          `first${format.extension}`,
          `joined${format.extension}`,
        ]);
        expect(prepared.plan.flacReencoded).toBe(format.key === "audioFlac");
        const result = await runExport({ config, session: service.current!, prepared });
        expect(result.success).toBe(true);

        const clipPath = path.join(outDir, `first${format.extension}`);
        const joinedPath = path.join(outDir, `joined${format.extension}`);
        const clipDuration = await probeDuration(clipPath);
        const joinedDuration = await probeDuration(joinedPath);
        expect(clipDuration).toBeGreaterThan(1.85);
        expect(clipDuration).toBeLessThan(2.25);
        expect(joinedDuration).toBeGreaterThan(5.8);
        expect(joinedDuration).toBeLessThan(6.3);
        if (format.key === "audioFlac") {
          expect(clipDuration).toBeCloseTo(2, 1);
          expect(joinedDuration).toBeCloseTo(6, 1);
        }

        const clipAudio = await decodeAudioSamples(clipPath);
        audioToneAt(clipPath, clipAudio, 0.5, 440);
        audioToneAt(clipPath, clipAudio, 1.3, 440);
        const joinedAudio = await decodeAudioSamples(joinedPath);
        audioToneAt(joinedPath, joinedAudio, 0.5, 440);
        audioToneAt(joinedPath, joinedAudio, 2.5, 1320);
        audioToneAt(joinedPath, joinedAudio, 4.3, 1760);
      });
    });
  }
});

describe("export planning and safety", () => {
  it("names files uniquely and never overwrites the source silently", async () => {
    await withHarness("naming", async ({ service, outDir }) => {
      const media = await open(service, fixtures.video);
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [
            { id: "1", name: "intro", start: 0, end: 2 },
            { id: "2", name: "intro", start: 2, end: 4 },
          ],
          removals: [{ id: "r", start: 4, end: 6 }],
          removalName: "../unsafe:name?",
        }),
      );
      expect(prepared.plan.outputs.map((output) => output.fileName)).toEqual([
        "intro.mp4",
        "intro (1).mp4",
        "unsafe name.mp4",
      ]);
      expect(prepared.plan.outputs.every((output) => output.outputPath.startsWith(outDir))).toBe(true);

      const sourceDir = path.join(path.dirname(outDir), "source-copy");
      await fs.mkdir(sourceDir, { recursive: true });
      const sourceCopy = path.join(sourceDir, "take.mp4");
      await fs.copyFile(fixtures.video, sourceCopy);
      const copiedMedia = await open(service, sourceCopy);
      const sameFolderPlan = await prepareExport(
        service.current!,
        requestFor(copiedMedia, sourceDir, {
          removals: [{ id: "r", start: 2, end: 4 }],
          removalName: "take",
          overwrite: true,
        }),
      );
      expect(sameFolderPlan.plan.outputs[0].fileName).not.toBe("take.mp4");
      expect(sameFolderPlan.plan.outputs[0].fileName).toBe("take (1).mp4");
      expect(sameFolderPlan.plan.outputs[0].renamedForConflict).toBe(true);
    });
  });

  it("renames existing-file conflicts unless overwrite is enabled", async () => {
    await withHarness("conflicts", async ({ service, outDir }) => {
      const media = await open(service, fixtures.video);
      await fs.writeFile(path.join(outDir, "intro.mp4"), "existing file placeholder", "utf8");
      const noOverwrite = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "1", name: "intro", start: 0, end: 2 }],
          removalName: "cut",
        }),
      );
      expect(noOverwrite.plan.outputs[0]).toMatchObject({
        fileName: "intro (1).mp4",
        renamedForConflict: true,
      });

      const overwrite = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [
            { id: "1", name: "intro", start: 0, end: 2 },
            { id: "2", name: "intro", start: 2, end: 4 },
          ],
          removals: [{ id: "3", start: 4, end: 6 }],
          removalName: "cut",
          overwrite: true,
        }),
      );
      expect(overwrite.plan.outputs.map((output) => output.fileName)).toEqual([
        "intro.mp4",
        "intro (1).mp4",
        "cut.mp4",
      ]);
    });
  });

  it("rejects empty and impossible requests", async () => {
    await withHarness("invalid", async ({ service, outDir, dir }) => {
      const media = await open(service, fixtures.video);
      await expect(prepareExport(service.current!, requestFor(media, outDir))).rejects.toMatchObject({
        code: "exportEmpty",
      });
      await expect(
        prepareExport(
          service.current!,
          requestFor(media, outDir, { removals: [{ id: "r", start: 0, end: media.duration }] }),
        ),
      ).rejects.toMatchObject({ code: "noRemainingContent" });
      await expect(
        prepareExport(
          service.current!,
          requestFor(media, path.join(dir, "missing-folder"), {
            clips: [{ id: "c", name: "clip", start: 2, end: 4 }],
          }),
        ),
      ).rejects.toMatchObject({ code: "exportFolder" });
    });
  });

  it("cancels before work begins and leaves no files behind", async () => {
    await withHarness("cancel", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.video);
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, {
          clips: [{ id: "c", name: "cancel me", start: 2, end: 4 }],
          removalName: "cut",
        }),
      );
      const controller = new AbortController();
      controller.abort();
      const result = await runExport({ config, session: service.current!, prepared, signal: controller.signal });
      expect(result.success).toBe(false);
      expect(result.canceled).toBe(true);
      expect(result.outputs).toEqual([]);
      expect(await fs.readdir(outDir)).toEqual([]);
    });
  });

  it("stops a multi-file export when cancellation arrives mid-run", async () => {
    await withHarness("cancel-mid-run", async ({ service, outDir, config }) => {
      const media = await open(service, fixtures.video);
      const total = 16;
      const clips = Array.from({ length: total }, (_, index) => ({
        id: `clip-${index}`,
        name: `part-${String(index).padStart(2, "0")}`,
        start: 2,
        end: 4.5,
      }));
      const prepared = await prepareExport(
        service.current!,
        requestFor(media, outDir, { clips, removalName: "cut" }),
      );
      const controller = new AbortController();
      let seen = 0;
      const result = await runExport({
        config,
        session: service.current!,
        prepared,
        signal: controller.signal,
        onProgress: (jobIndex, _progress) => {
          seen += 1;
          if (jobIndex >= 2 && !controller.signal.aborted) controller.abort();
        },
      });
      expect(seen).toBeGreaterThan(0);
      expect(result.success).toBe(false);
      expect(result.canceled).toBe(true);
      expect(result.outputs.length).toBeGreaterThanOrEqual(2);
      expect(result.outputs.length).toBeLessThan(total);
      const files = await fs.readdir(outDir);
      expect(files.sort()).toEqual(result.outputs.map((output) => output.fileName).sort());
    });
  });

  it("refuses to open unsupported extensions", async () => {
    await withHarness("unsupported", async ({ service, dir }) => {
      const unsupported = path.join(dir, "notes.txt");
      await fs.writeFile(unsupported, "not media", "utf8");
      await expect(service.open(unsupported)).rejects.toBeInstanceOf(AppError);
      await expect(service.open(unsupported)).rejects.toMatchObject({ code: "unsupportedFormat" });
    });
  });
});
