import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, projectRoot, readLocaleMessages } from "./helpers";

interface MockServer {
  url: string;
  close: () => Promise<void>;
}

interface MockRelease {
  version: string;
  asset?: {
    name: string;
    content: Buffer;
    checksum?: string;
  };
}

async function startUpdateServer(release: MockRelease): Promise<MockServer> {
  const asset = release.asset;
  const checksum =
    asset?.checksum ??
    (asset ? `${createHash("sha256").update(asset.content).digest("hex")}  ${asset.name}\n` : undefined);
  let baseUrl = "";
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (pathname === "/latest") {
      const assets = asset
        ? [
            {
              name: asset.name,
              size: asset.content.length,
              browser_download_url: `${baseUrl}/${asset.name}`,
            },
            {
              name: `${asset.name}.sha256`,
              size: checksum?.length ?? 0,
              browser_download_url: `${baseUrl}/${asset.name}.sha256`,
            },
          ]
        : [];
      response
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ tag_name: `v${release.version}`, assets }));
      return;
    }
    if (asset && pathname === `/${asset.name}`) {
      response
        .writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Content-Length": asset.content.length,
        })
        .end(asset.content);
      return;
    }
    if (asset && checksum && pathname === `/${asset.name}.sha256`) {
      response.writeHead(200, { "Content-Type": "text/plain" }).end(checksum);
      return;
    }
    response.writeHead(404).end("not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not resolve the mock release port");
  baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    url: baseUrl,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}

async function currentVersion(): Promise<string> {
  const pkg = JSON.parse(await fs.readFile(path.join(projectRoot, "package.json"), "utf8")) as { version: string };
  return pkg.version;
}

function nextMajor(version: string): string {
  const major = Number(version.split(".")[0]);
  if (!Number.isFinite(major)) throw new Error(`Unexpected package version: ${version}`);
  return `${major + 1}.0.0`;
}

async function waitForUpdateCheck(page: Page, status: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const state = await page.evaluate(() => window.parebyte.getUpdateState());
        return state.status;
      },
      { timeout: 20_000 },
    )
    .toBe(status);
}

async function createDownloadDir(): Promise<{ root: string; path: string }> {
  const root = await fs.mkdtemp(path.join(tmpdir(), "parebyte-update-downloads-"));
  return { root, path: path.join(root, "Downloads") };
}

test("automatically reports an update, downloads a verified AppImage, and can check again from the header", async () => {
  const current = await currentVersion();
  const version = nextMajor(current);
  const assetName = `Parebyte-${version}-x86_64.AppImage`;
  const content = Buffer.from("#!/bin/sh\necho Parebyte update fixture\n", "utf8");
  const downloads = await createDownloadDir();
  const server = await startUpdateServer({ version, asset: { name: assetName, content } });
  let handle: Awaited<ReturnType<typeof launchApp>> | null = null;
  try {
    handle = await launchApp({
      env: {
        PAREBYTE_UPDATE_API_URL: `${server.url}/latest`,
        PAREBYTE_UPDATE_DOWNLOAD_DIR: downloads.path,
      },
    });
    const page = handle.page;
    const banner = page.getByTestId("update-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(version);
    await expect(banner).toContainText(current);

    await banner.getByTestId("update-download").click();
    await expect(page.getByTestId("update-show-folder")).toBeVisible();
    const filePath = path.join(downloads.path, assetName);
    expect(await fs.readFile(filePath, "utf8")).toBe(content.toString("utf8"));
    const mode = (await fs.stat(filePath)).mode;
    expect(mode & 0o111).not.toBe(0);

    await page.getByTestId("update-dismiss").click();
    await expect(banner).toHaveCount(0);
    await expect(page.locator(".update-dot")).toBeVisible();

    await page.getByTestId("update-button").click();
    await expect(banner).toBeVisible();
    await expect(page.getByTestId("update-show-folder")).toBeVisible();
  } finally {
    await handle?.close();
    await server.close();
    await fs.rm(downloads.root, { recursive: true, force: true });
  }
});

test("manual update check reports the current version as up to date", async () => {
  const current = await currentVersion();
  const downloads = await createDownloadDir();
  const server = await startUpdateServer({ version: current });
  let handle: Awaited<ReturnType<typeof launchApp>> | null = null;
  try {
    handle = await launchApp({
      env: {
        PAREBYTE_UPDATE_API_URL: `${server.url}/latest`,
        PAREBYTE_UPDATE_DOWNLOAD_DIR: downloads.path,
      },
    });
    const page = handle.page;
    await waitForUpdateCheck(page, "up-to-date");
    await expect(page.getByTestId("update-banner")).toHaveCount(0);
    await expect(page.getByTestId("update-button")).toBeEnabled();

    const english = await readLocaleMessages("en");
    const updates = english.messages.updates as Record<string, unknown>;
    const expected = String(updates.upToDate).replace("{version}", current);
    await page.getByTestId("update-button").click();
    await expect(page.locator(".toast-message")).toContainText(expected);
  } finally {
    await handle?.close();
    await server.close();
    await fs.rm(downloads.root, { recursive: true, force: true });
  }
});
