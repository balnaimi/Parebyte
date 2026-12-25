const FORBIDDEN_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
export const MAX_STEM_LENGTH = 100;

/** Removes characters that are invalid in filenames on common filesystems. */
export function sanitizeStem(input: string, fallback = "clip"): string {
  let value = input.normalize("NFC").replace(FORBIDDEN_FILENAME_CHARS, " ");
  value = value.replace(/\s+/g, " ").trim();
  value = value.replace(/^\.+/, "").replace(/\.+$/, "").trim();
  const characters = Array.from(value);
  if (characters.length > MAX_STEM_LENGTH) {
    value = characters.slice(0, MAX_STEM_LENGTH).join("").replace(/[.\s]+$/g, "");
  }
  if (!value) return fallback;
  if (WINDOWS_RESERVED_NAMES.test(value)) return `${value}-`;
  return value;
}

export function stripMatchingExtension(name: string, extension: string): string {
  if (!extension) return name;
  const normalizedExtension = extension.startsWith(".") ? extension : `.${extension}`;
  if (name.toLowerCase().endsWith(normalizedExtension.toLowerCase())) {
    return name.slice(0, -normalizedExtension.length);
  }
  return name;
}

export function normaliseStem(rawName: string, extension: string, fallback: string): string {
  const trimmed = rawName.trim();
  const withoutExtension = stripMatchingExtension(trimmed, extension);
  return sanitizeStem(withoutExtension, fallback);
}

/** Generates base.ext, base (1).ext, base (2).ext, ... */
export function candidateFileNames(stem: string, extension: string, limit = 10_000): string[] {
  const names: string[] = [];
  const suffix = extension.startsWith(".") ? extension : `.${extension}`;
  for (let index = 0; index < limit; index += 1) {
    names.push(index === 0 ? `${stem}${suffix}` : `${stem} (${index})${suffix}`);
  }
  return names;
}

export function pickUniqueFileName(
  stem: string,
  extension: string,
  isTaken: (fileName: string) => boolean,
): string {
  const suffix = extension.startsWith(".") ? extension : `.${extension}`;
  for (let index = 0; index < 10_000; index += 1) {
    const candidate = index === 0 ? `${stem}${suffix}` : `${stem} (${index})${suffix}`;
    if (!isTaken(candidate)) return candidate;
  }
  return `${stem}-${Date.now()}${suffix}`;
}

export function fileNameKey(fileName: string): string {
  return fileName.normalize("NFC").toLocaleLowerCase("en-US");
}

export function baseNameOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index > 0 ? fileName.slice(0, index) : fileName;
}

export function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index > 0 ? fileName.slice(index).toLowerCase() : "";
}
