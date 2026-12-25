export interface FormatTimeOptions {
  alwaysHours?: boolean;
}

function clampSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return seconds;
}

/**
 * Formats seconds as MM:SS.mmm or HH:MM:SS.mmm.
 * Time codes stay in Western digits because they are used inside LTR editing controls.
 */
export function formatTime(seconds: number, options: FormatTimeOptions = {}): string {
  const safe = clampSeconds(seconds);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const showHours = options.alwaysHours || hours > 0;
  const base = showHours
    ? `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
    : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${base}.${String(ms).padStart(3, "0")}`;
}

/** Formats seconds for ruler labels; precision follows the tick step. */
export function formatRulerTime(seconds: number, step: number, forceHours = false): string {
  const safe = clampSeconds(seconds);
  const showHours = forceHours || safe >= 3600;
  const totalSeconds = Math.floor(safe + 1e-7);
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  let fraction = "";
  if (step < 0.1) {
    fraction = `.${Math.floor((safe - Math.floor(safe)) * 100 + 1e-6)
      .toString()
      .padStart(2, "0")}`;
  } else if (step < 1) {
    fraction = `.${Math.floor((safe - Math.floor(safe)) * 10 + 1e-6).toString()}`;
  }
  if (showHours) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}${fraction}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}${fraction}`;
}

/**
 * Parses SS, MM:SS, or HH:MM:SS (fractional seconds allowed).
 * Returns null for invalid input.
 */
export function parseTime(input: string): number | null {
  const raw = input.trim().replace(/,/g, ".");
  if (!raw) return null;
  const parts = raw.split(":");
  if (parts.length > 3) return null;
  const numbers: number[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index].trim();
    if (!part) return null;
    if (index < parts.length - 1) {
      if (!/^\d+$/.test(part)) return null;
      numbers.push(Number(part));
    } else {
      if (!/^\d+(?:\.\d+)?$/.test(part)) return null;
      numbers.push(Number(part));
    }
  }
  if (numbers.some((value) => !Number.isFinite(value))) return null;
  if (parts.length === 3) {
    if (numbers[1] >= 60 || numbers[2] >= 60) return null;
    return numbers[0] * 3600 + numbers[1] * 60 + numbers[2];
  }
  if (parts.length === 2) {
    if (numbers[1] >= 60) return null;
    return numbers[0] * 60 + numbers[1];
  }
  return numbers[0];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

export function clampTime(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.min(Math.max(seconds, 0), Math.max(duration, 0));
}

export function formatFps(fps: number | undefined): string | null {
  if (!fps || !Number.isFinite(fps) || fps <= 0) return null;
  const rounded = Math.round(fps * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}
