import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { protocol } from "electron";
import { MEDIA_HOST, MEDIA_SCHEME } from "../shared/constants";
import type { MediaService } from "./mediaService";

const MIME_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".mkv": "video/x-matroska",
  ".webm": "video/webm",
  ".avi": "video/x-msvideo",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".m4b": "audio/mp4",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".oga": "audio/ogg",
  ".opus": "audio/ogg",
  ".aiff": "audio/aiff",
  ".aif": "audio/aiff",
};

type RangeResult = { start: number; end: number } | "invalid" | null;

function parseRange(rangeHeader: string | null, size: number): RangeResult {
  if (!rangeHeader) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return "invalid";
  const [, startText, endText] = match;
  if (!startText && !endText) return "invalid";
  if (!startText) {
    const suffixLength = Number(endText);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return "invalid";
    return { start: Math.max(size - suffixLength, 0), end: size - 1 };
  }
  const start = Number(startText);
  let end = endText ? Number(endText) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "invalid";
  if (start >= size || start < 0) return "invalid";
  end = Math.min(end, size - 1);
  if (end < start) return "invalid";
  return { start, end };
}

function contentTypeFor(filePath: string): string {
  return MIME_TYPES[path.extname(filePath).toLowerCase()] ?? "application/octet-stream";
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

export function registerMediaProtocol(service: MediaService): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== MEDIA_HOST) return notFound();
      const token = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
      if (!token) return notFound();
      const filePath = service.resolveToken(token);
      if (!filePath) return notFound();
      const stats = await fs.stat(filePath);
      if (!stats.isFile()) return notFound();

      const headers = new Headers({
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
        "Content-Type": contentTypeFor(filePath),
        "Access-Control-Allow-Origin": "*",
      });
      const range = parseRange(request.headers.get("range"), stats.size);
      if (range === "invalid") {
        return new Response(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${stats.size}` },
        });
      }
      const isHead = request.method === "HEAD";

      if (range) {
        headers.set("Content-Range", `bytes ${range.start}-${range.end}/${stats.size}`);
        headers.set("Content-Length", String(range.end - range.start + 1));
        const body = isHead
          ? null
          : (Readable.toWeb(createReadStream(filePath, { start: range.start, end: range.end })) as ReadableStream<Uint8Array>);
        return new Response(body, { status: 206, headers });
      }

      headers.set("Content-Length", String(stats.size));
      const body = isHead
        ? null
        : (Readable.toWeb(createReadStream(filePath)) as ReadableStream<Uint8Array>);
      return new Response(body, { status: 200, headers });
    } catch (error) {
      console.warn("Media protocol error:", error);
      return new Response("Internal error", { status: 500 });
    }
  });
}
