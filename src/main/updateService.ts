import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, promises as fs } from "node:fs";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { UpdateDownloadState, UpdateRelease, UpdateState } from "../shared/types";
import { compareVersions, parseVersion } from "../shared/version";
import { AppError } from "./errors";

export const DEFAULT_UPDATE_API_URL =
  "https://api.github.com/repos/balnaimi/Parebyte/releases/latest";

const REQUEST_TIMEOUT_MS = 12_000;
const PROGRESS_INTERVAL_MS = 120;
const API_VERSION = "2022-11-28";

export interface UpdateServiceOptions {
  currentVersion: string;
  endpoint: string;
  downloadDir: string;
  userAgent: string;
  onState?: (state: UpdateState) => void;
  fetchImpl?: typeof fetch;
}

function idleDownload(): UpdateDownloadState {
  return {
    status: "idle",
    progress: 0,
    received: 0,
    total: 0,
    fileName: null,
    filePath: null,
    errorCode: null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asHttpUrl(value: unknown): string | null {
  const text = asString(value);
  if (!text) return null;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function expectedAssetName(version: string): string {
  return `Parebyte-${version}-x86_64.AppImage`;
}

function releaseFromGithub(data: unknown, currentVersion: string): UpdateRelease | null {
  const record = asRecord(data);
  const tag = record ? asString(record.tag_name) : null;
  if (!record || !tag) throw new AppError("updateReleaseInvalid");
  if (!parseVersion(currentVersion)) throw new AppError("updateReleaseInvalid");
  const version = tag.replace(/^v/i, "");
  if (!parseVersion(version)) throw new AppError("updateReleaseInvalid");
  const comparison = compareVersions(version, currentVersion);
  if (comparison === null) throw new AppError("updateReleaseInvalid");
  if (comparison <= 0) return null;

  const assetName = expectedAssetName(version);
  const checksumName = `${assetName}.sha256`;
  const assets = Array.isArray(record.assets) ? record.assets : [];
  const findAsset = (name: string) => {
    for (const item of assets) {
      const asset = asRecord(item);
      if (asset && asString(asset.name) === name) return asset;
    }
    return null;
  };
  const asset = findAsset(assetName);
  const checksumAsset = findAsset(checksumName);
  if (!asset || !checksumAsset) throw new AppError("updateNoAsset", assetName);

  const assetUrl = asHttpUrl(asset.browser_download_url);
  const checksumUrl = asHttpUrl(checksumAsset.browser_download_url);
  const assetSize = typeof asset.size === "number" ? asset.size : NaN;
  if (!assetUrl || !checksumUrl || !Number.isSafeInteger(assetSize) || assetSize <= 0) {
    throw new AppError("updateNoAsset", assetName);
  }

  return {
    version,
    tag,
    assetName,
    assetUrl,
    assetSize,
    checksumUrl,
  };
}

function parseChecksum(text: string): string {
  const match = /^\s*([0-9a-fA-F]{64})(?:\s+\*?(.+))?/.exec(text);
  if (!match) throw new AppError("updateChecksumFailed");
  return match[1].toLowerCase();
}

function errorCodeFrom(error: unknown, fallback: string): string {
  return error instanceof AppError ? error.code : fallback;
}

function uniqueDownloadPath(directory: string, fileName: string): string {
  const parsed = path.parse(fileName);
  for (let index = 0; index < 10_000; index += 1) {
    const candidate = index === 0 ? fileName : `${parsed.name} (${index})${parsed.ext}`;
    const fullPath = path.join(directory, candidate);
    if (!existsSync(fullPath)) return fullPath;
  }
  throw new AppError("updateDownloadFailed", "Could not choose a file name.");
}

async function hashFile(filePath: string, signal: AbortSignal): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) {
    if (signal.aborted) throw new AppError("canceled");
    hash.update(chunk);
  }
  if (signal.aborted) throw new AppError("canceled");
  return hash.digest("hex");
}

export class UpdateService {
  private readonly options: UpdateServiceOptions;
  private readonly fetchImpl: typeof fetch;
  private state: UpdateState;
  private checkPromise: Promise<UpdateState> | null = null;
  private downloadController: AbortController | null = null;

  constructor(options: UpdateServiceOptions) {
    this.options = options;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.state = {
      status: "idle",
      currentVersion: options.currentVersion,
      release: null,
      errorCode: null,
      download: idleDownload(),
    };
  }

  getState(): UpdateState {
    return {
      ...this.state,
      release: this.state.release ? { ...this.state.release } : null,
      download: { ...this.state.download },
    };
  }

  private emit(): void {
    this.options.onState?.(this.getState());
  }

  private setDownload(download: UpdateDownloadState): void {
    this.state = { ...this.state, download };
    this.emit();
  }

  private get downloadActive(): boolean {
    return this.downloadController !== null;
  }

  checkForUpdates(): Promise<UpdateState> {
    if (this.checkPromise) return this.checkPromise;
    if (this.downloadActive) return Promise.resolve(this.getState());

    this.state = { ...this.state, status: "checking", errorCode: null };
    this.emit();
    const promise = (async () => {
      try {
        const release = await this.fetchLatestRelease();
        const previous = this.state;
        if (!release) {
          this.state = {
            ...previous,
            status: "up-to-date",
            release: null,
            errorCode: null,
            download: idleDownload(),
          };
        } else {
          const sameRelease = previous.release?.version === release.version;
          this.state = {
            ...previous,
            status: "available",
            release,
            errorCode: null,
            download: sameRelease ? previous.download : idleDownload(),
          };
        }
      } catch (error) {
        this.state = {
          ...this.state,
          status: "error",
          errorCode: errorCodeFrom(error, "updateCheckFailed"),
        };
      }
      this.emit();
      return this.getState();
    })().finally(() => {
      this.checkPromise = null;
    });
    this.checkPromise = promise;
    return promise;
  }

  startDownload(): void {
    if (this.checkPromise) throw new AppError("updateBusy");
    if (this.downloadActive) throw new AppError("updateBusy");
    const release = this.state.release;
    if (!release) throw new AppError("updateUnavailable");

    const controller = new AbortController();
    this.downloadController = controller;
    this.state = {
      ...this.state,
      download: {
        status: "downloading",
        progress: 0,
        received: 0,
        total: release.assetSize,
        fileName: release.assetName,
        filePath: null,
        errorCode: null,
      },
    };
    this.emit();
    void this.performDownload(release, controller).catch((error) => {
      if (this.downloadController === controller) this.downloadController = null;
      if (controller.signal.aborted) {
        this.setDownload(idleDownload());
      } else {
        console.error("Parebyte update download failed:", error);
        this.setDownload({
          ...idleDownload(),
          status: "error",
          errorCode: errorCodeFrom(error, "updateDownloadFailed"),
        });
      }
    });
  }

  cancelDownload(): boolean {
    if (!this.downloadController) return false;
    this.downloadController.abort();
    return true;
  }

  dispose(): void {
    this.downloadController?.abort();
    this.downloadController = null;
  }

  private async fetchLatestRelease(): Promise<UpdateRelease | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.fetchImpl(this.options.endpoint, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": this.options.userAgent,
          "X-GitHub-Api-Version": API_VERSION,
        },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new AppError("updateCheckFailed", `HTTP ${response.status}`);
      }
      let data: unknown;
      try {
        data = await response.json();
      } catch {
        throw new AppError("updateReleaseInvalid");
      }
      return releaseFromGithub(data, this.options.currentVersion);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("updateCheckFailed", error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(timer);
    }
  }

  private async performDownload(release: UpdateRelease, controller: AbortController): Promise<void> {
    let partPath: string | null = null;
    try {
      const checksumResponse = await this.fetchImpl(release.checksumUrl, {
        headers: { "User-Agent": this.options.userAgent },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!checksumResponse.ok) {
        throw new AppError("updateDownloadFailed", `Checksum HTTP ${checksumResponse.status}`);
      }
      const expectedHash = parseChecksum(await checksumResponse.text());

      await fs.mkdir(this.options.downloadDir, { recursive: true });
      const destination = uniqueDownloadPath(this.options.downloadDir, release.assetName);
      partPath = `${destination}.part`;
      this.setDownload({
        status: "downloading",
        progress: 0,
        received: 0,
        total: release.assetSize,
        fileName: path.basename(destination),
        filePath: null,
        errorCode: null,
      });

      const response = await this.fetchImpl(release.assetUrl, {
        headers: { "User-Agent": this.options.userAgent },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        throw new AppError("updateDownloadFailed", `Download HTTP ${response.status}`);
      }

      let received = 0;
      let lastProgress = 0;
      const onChunk = (count: number) => this.onProgress(release, destination, count);
      const progress = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          if (controller.signal.aborted) {
            callback(new AppError("canceled"));
            return;
          }
          received += chunk.length;
          const now = Date.now();
          if (now - lastProgress >= PROGRESS_INTERVAL_MS || received >= release.assetSize) {
            lastProgress = now;
            onChunk(received);
          }
          callback(null, chunk);
        },
      });
      const body = response.body as unknown as import("node:stream/web").ReadableStream<Uint8Array>;
      await pipeline(
        Readable.fromWeb(body),
        progress,
        createWriteStream(partPath, { flags: "w", mode: 0o600 }),
      );
      if (controller.signal.aborted) throw new AppError("canceled");
      if (received !== release.assetSize) {
        throw new AppError("updateDownloadFailed", `Expected ${release.assetSize} bytes, received ${received}`);
      }

      this.setDownload({
        status: "verifying",
        progress: 1,
        received,
        total: release.assetSize,
        fileName: path.basename(destination),
        filePath: null,
        errorCode: null,
      });
      const actualHash = await hashFile(partPath, controller.signal);
      if (controller.signal.aborted) throw new AppError("canceled");
      if (actualHash !== expectedHash) throw new AppError("updateChecksumFailed");

      await fs.rename(partPath, destination);
      partPath = null;
      await fs.chmod(destination, 0o755).catch(() => undefined);
      this.setDownload({
        status: "downloaded",
        progress: 1,
        received,
        total: release.assetSize,
        fileName: path.basename(destination),
        filePath: destination,
        errorCode: null,
      });
    } catch (error) {
      if (partPath) await fs.rm(partPath, { force: true }).catch(() => undefined);
      if (controller.signal.aborted || (error instanceof AppError && error.code === "canceled")) {
        this.setDownload(idleDownload());
        return;
      }
      this.setDownload({
        ...idleDownload(),
        status: "error",
        errorCode: errorCodeFrom(error, "updateDownloadFailed"),
      });
    } finally {
      if (this.downloadController === controller) this.downloadController = null;
    }
  }

  private onProgress(release: UpdateRelease, destination: string, received: number): void {
    this.setDownload({
      status: "downloading",
      progress: Math.min(1, received / release.assetSize),
      received,
      total: release.assetSize,
      fileName: path.basename(destination),
      filePath: null,
      errorCode: null,
    });
  }
}
