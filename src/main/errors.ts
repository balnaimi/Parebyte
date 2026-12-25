import type { AppErrorPayload } from "../shared/types";

export class AppError extends Error {
  readonly code: string;
  readonly detail?: string;

  constructor(code: string, detail?: string) {
    super(detail || code);
    this.name = "AppError";
    this.code = code;
    this.detail = detail;
  }
}

export function toErrorPayload(error: unknown): AppErrorPayload {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.detail || error.code,
      detail: error.detail,
    };
  }
  if (error instanceof Error) {
    return { code: "unknown", message: error.message };
  }
  return { code: "unknown", message: String(error) };
}

export function combineErrorCodes(error: unknown): string {
  if (error instanceof AppError) return error.code;
  if (error instanceof Error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return "fileNotFound";
    if (code === "EACCES" || code === "EPERM") return "writeFailed";
    if (code === "ENOSPC") return "writeFailed";
  }
  return "unknown";
}
