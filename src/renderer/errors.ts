import type { AppErrorPayload } from "../shared/types";
import { IPC_ERROR_PREFIX } from "../shared/ipc";

export interface UiError {
  code: string;
  message: string;
  detail?: string;
}

export function toUiError(error: unknown): UiError {
  if (error && typeof error === "object") {
    const record = error as { code?: unknown; message?: unknown; detail?: unknown };
    const message = typeof record.message === "string" ? record.message : String(error);
    if (message.startsWith(IPC_ERROR_PREFIX)) {
      try {
        const payload = JSON.parse(message.slice(IPC_ERROR_PREFIX.length)) as {
          code?: unknown;
          message?: unknown;
          detail?: unknown;
        };
        return {
          code: typeof payload.code === "string" ? payload.code : "unknown",
          message: typeof payload.message === "string" ? payload.message : String(error),
          detail: typeof payload.detail === "string" ? payload.detail : undefined,
        };
      } catch {
        // Fall through to the default handling below.
      }
    }
    const code = typeof record.code === "string" ? record.code : "unknown";
    const detail = typeof record.detail === "string" ? record.detail : undefined;
    return { code, message, detail };
  }
  return { code: "unknown", message: String(error) };
}

export function fromPayload(payload: AppErrorPayload | undefined): UiError {
  if (!payload) return { code: "unknown", message: "unknown" };
  return { code: payload.code, message: payload.message, detail: payload.detail };
}

export function shortenDetail(detail: string | undefined, maxLength = 240): string | undefined {
  if (!detail) return undefined;
  const flat = detail.replace(/\s+/g, " ").trim();
  if (!flat) return undefined;
  return flat.length > maxLength ? `${flat.slice(0, maxLength)}…` : flat;
}
