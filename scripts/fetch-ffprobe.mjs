#!/usr/bin/env node
/**
 * Fetches the FFprobe build that matches the bundled FFmpeg 7.0.2 static build.
 * Run this only if vendor/bin/ffprobe is not present (for example after a fresh checkout
 * where large binary assets were not committed).
 */
import { createWriteStream, existsSync, mkdirSync, copyFileSync, chmodSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import https from "node:https";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "vendor", "bin", "ffprobe");
const FFMPEG_VERSION = "7.0.2";
const archiveUrl = `https://johnvansickle.com/ffmpeg/releases/ffmpeg-${FFMPEG_VERSION}-amd64-static.tar.xz`;

if (existsSync(target)) {
  console.log("vendor/bin/ffprobe already exists.");
  process.exit(0);
}

if (process.platform !== "linux" || process.arch !== "x64") {
  console.error("The bundled FFprobe download is for Linux x64 only.");
  process.exit(1);
}

mkdirSync(path.join(root, "vendor", "bin"), { recursive: true });
const downloads = path.join(root, ".cache", "downloads");
mkdirSync(downloads, { recursive: true });
const archivePath = path.join(downloads, `ffmpeg-${FFMPEG_VERSION}-amd64-static.tar.xz`);
const extractDir = path.join(downloads, `ffmpeg-${FFMPEG_VERSION}-amd64-static`);

function download(url, destination) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Download failed with HTTP ${response.statusCode}`));
        return;
      }
      const file = createWriteStream(destination);
      response.pipe(file);
      file.on("finish", () => file.close(resolve));
      file.on("error", reject);
    });
    request.on("error", reject);
  });
}

try {
  if (!existsSync(extractDir)) {
    if (!existsSync(archivePath)) {
      console.log(`Downloading ${archiveUrl}`);
      await download(archiveUrl, archivePath);
    }
    const result = spawnSync("tar", ["-xJf", archivePath, "-C", downloads], { stdio: "inherit" });
    if (result.status !== 0) throw new Error("Could not extract the FFprobe archive");
  }
  const extractedBinary = path.join(extractDir, "ffprobe");
  if (!existsSync(extractedBinary)) throw new Error("Archive does not contain an ffprobe binary");
  copyFileSync(extractedBinary, target);
  chmodSync(target, 0o755);
  const license = path.join(path.dirname(extractedBinary), "GPLv3.txt");
  if (existsSync(license)) {
    copyFileSync(license, path.join(root, "vendor", "bin", "FFmpeg-LICENSE.txt"));
  }
  rmSync(archivePath, { force: true });
  console.log("Bundled FFprobe is ready at vendor/bin/ffprobe.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
