import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UpdateService } from "../../src/main/updateService";
import type { UpdateState } from "../../src/shared/types";

interface ReleaseFixture {
  version: string;
  content?: Buffer;
  includeAssets?: boolean;
  checksumOverride?: string;
  failLatest?: boolean;
}

async function withReleaseServer(
  fixture: ReleaseFixture,
  run: (endpoint: string) => Promise<void>,
): Promise<void> {
  const assetName = `Parebyte-${fixture.version}-x86_64.AppImage`;
  const content = fixture.content ?? Buffer.alloc(0);
  const checksum = fixture.checksumOverride ?? `${createHash("sha256").update(content).digest("hex")}  ${assetName}\n`;
  let baseUrl = "";
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (pathname === "/latest") {
      if (fixture.failLatest) {
        response.writeHead(500).end("server error");
        return;
      }
      const includeAssets = fixture.includeAssets !== false;
      const payload = {
        tag_name: `v${fixture.version}`,
        assets: includeAssets
          ? [
              {
                name: assetName,
                size: content.length,
                browser_download_url: `${baseUrl}/${assetName}`,
              },
              {
                name: `${assetName}.sha256`,
                size: checksum.length,
                browser_download_url: `${baseUrl}/${assetName}.sha256`,
              },
            ]
          : [],
      };
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
      return;
    }
    if (fixture.includeAssets !== false && pathname === `/${assetName}`) {
      response.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Length": content.length,
      });
      response.end(content);
      return;
    }
    if (fixture.includeAssets !== false && pathname === `/${assetName}.sha256`) {
      response.writeHead(200, { "Content-Type": "text/plain" }).end(checksum);
      return;
    }
    response.writeHead(404).end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not resolve the update server port");
  baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(`${baseUrl}/latest`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
}

async function tempDir(): Promise<string> {
  return fs.mkdtemp(path.join(tmpdir(), "parebyte-updates-"));
}

async function waitForDownload(service: UpdateService): Promise<UpdateState> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const state = service.getState();
    if (state.download.status === "downloaded" || state.download.status === "error") return state;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("Timed out waiting for the update download");
}

describe("update service", () => {
  it("detects a newer release and verifies the downloaded AppImage", async () => {
    const content = Buffer.from("#!/bin/sh\necho Parebyte update fixture\n");
    const assetName = "Parebyte-3.0.1-x86_64.AppImage";
    await withReleaseServer({ version: "3.0.1", content }, async (endpoint) => {
      const downloadDir = await tempDir();
      try {
        const service = new UpdateService({
          currentVersion: "2.0.0",
          endpoint,
          downloadDir,
          userAgent: "Parebyte/test",
        });
        const checked = await service.checkForUpdates();
        expect(checked.status).toBe("available");
        expect(checked.errorCode).toBeNull();
        expect(checked.release).toMatchObject({
          version: "3.0.1",
          assetName,
          assetSize: content.length,
        });
        expect(checked.download.status).toBe("idle");

        service.startDownload();
        const state = await waitForDownload(service);
        expect(state.download.status).toBe("downloaded");
        expect(state.download.errorCode).toBeNull();
        expect(state.download.progress).toBe(1);
        expect(state.download.fileName).toBe(assetName);
        const filePath = path.join(downloadDir, assetName);
        expect(state.download.filePath).toBe(filePath);
        expect(await fs.readFile(filePath, "utf8")).toBe(content.toString());
        const mode = (await fs.stat(filePath)).mode;
        expect(mode & 0o111).not.toBe(0);
      } finally {
        await fs.rm(downloadDir, { recursive: true, force: true });
      }
    });
  });

  it("rejects a download that does not match the published checksum", async () => {
    const content = Buffer.from("#!/bin/sh\necho corrupted update\n");
    const assetName = "Parebyte-3.0.2-x86_64.AppImage";
    await withReleaseServer(
      {
        version: "3.0.2",
        content,
        checksumOverride: `${"0".repeat(64)}  ${assetName}\n`,
      },
      async (endpoint) => {
        const downloadDir = await tempDir();
        try {
          const service = new UpdateService({
            currentVersion: "2.0.0",
            endpoint,
            downloadDir,
            userAgent: "Parebyte/test",
          });
          expect((await service.checkForUpdates()).status).toBe("available");
          service.startDownload();
          const state = await waitForDownload(service);
          expect(state.download.status).toBe("error");
          expect(state.download.errorCode).toBe("updateChecksumFailed");
          expect(await fs.readdir(downloadDir)).toEqual([]);
        } finally {
          await fs.rm(downloadDir, { recursive: true, force: true });
        }
      },
    );
  });

  it("reports the current release as up to date", async () => {
    await withReleaseServer({ version: "2.0.0", includeAssets: false }, async (endpoint) => {
      const downloadDir = await tempDir();
      try {
        const service = new UpdateService({
          currentVersion: "2.0.0",
          endpoint,
          downloadDir,
          userAgent: "Parebyte/test",
        });
        const state = await service.checkForUpdates();
        expect(state.status).toBe("up-to-date");
        expect(state.release).toBeNull();
        expect(state.download.status).toBe("idle");
      } finally {
        await fs.rm(downloadDir, { recursive: true, force: true });
      }
    });
  });

  it("reports a failed check without throwing", async () => {
    await withReleaseServer({ version: "3.0.0", failLatest: true }, async (endpoint) => {
      const downloadDir = await tempDir();
      try {
        const service = new UpdateService({
          currentVersion: "2.0.0",
          endpoint,
          downloadDir,
          userAgent: "Parebyte/test",
        });
        const state = await service.checkForUpdates();
        expect(state.status).toBe("error");
        expect(state.errorCode).toBe("updateCheckFailed");
        expect(state.release).toBeNull();
      } finally {
        await fs.rm(downloadDir, { recursive: true, force: true });
      }
    });
  });
});
