import { _electron as electron, expect, test } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const projectRoot = process.cwd();
const siteRoot = path.join(projectRoot, "docs");
const harness = path.join(projectRoot, "tests", "support", "site-app", "main.cjs");

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

let server: Server;
let baseUrl = "";

test.beforeAll(async () => {
  server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const relative = requestUrl.pathname === "/" ? "index.html" : requestUrl.pathname.replace(/^\/+/, "");
      const filePath = path.resolve(siteRoot, relative);
      if (!filePath.startsWith(siteRoot + path.sep)) {
        response.writeHead(403).end("Forbidden");
        return;
      }
      const body = await fs.readFile(filePath);
      response.writeHead(200, { "Content-Type": contentTypes[path.extname(filePath)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end("Not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not resolve the local site port");
  baseUrl = `http://127.0.0.1:${address.port}/`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
});

interface SiteLocale {
  meta: { code: string; name: string; direction: string; title: string; description: string };
  messages: Record<string, any>;
}

async function siteLocale(code: "en" | "ar"): Promise<SiteLocale> {
  return JSON.parse(await fs.readFile(path.join(siteRoot, "locales", `${code}.json`), "utf8")) as SiteLocale;
}

test("defaults to English and switches to Arabic without reloading", async () => {
  const english = await siteLocale("en");
  const arabic = await siteLocale("ar");
  const tempRoot = await fs.mkdtemp(path.join(tmpdir(), "parebyte-site-e2e-"));
  const configRoot = path.join(tempRoot, "config");
  const cacheRoot = path.join(tempRoot, "cache");
  await fs.mkdir(configRoot, { recursive: true });
  await fs.mkdir(cacheRoot, { recursive: true });

  const app = await electron.launch({
    args: [harness, baseUrl, "--ozone-platform=x11", "--disable-gpu"],
    cwd: projectRoot,
    env: { ...process.env, XDG_CONFIG_HOME: configRoot, XDG_CACHE_HOME: cacheRoot },
    timeout: 60_000,
  });
  try {
    const page = await app.firstWindow({ timeout: 60_000 });
    await page.waitForFunction(() => document.getElementById("language-toggle-label")?.textContent !== "AR");

    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("h1")).toContainText(String(english.messages.hero.titleLine1));
    await expect(page.locator("#language-toggle-label")).toHaveText(arabic.meta.name);
    await expect(page).toHaveTitle(english.meta.title);

    await page.locator("#language-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("h1")).toContainText(String(arabic.messages.hero.titleLine1));
    await expect(page.locator("h1")).toContainText(String(arabic.messages.hero.titleLine2));
    await expect(page.locator("#language-toggle-label")).toHaveText(english.meta.name);
    await expect(page).toHaveTitle(arabic.meta.title);
    await expect(page.locator("#meta-description")).toHaveAttribute("content", arabic.meta.description);
    await expect(page.locator("nav")).toHaveAttribute("aria-label", String(arabic.messages.nav.primary));

    await page.locator("#language-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("h1")).toContainText(String(english.messages.hero.titleLine1));
  } finally {
    await app.close();
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});
