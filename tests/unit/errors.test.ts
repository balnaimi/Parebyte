import { describe, expect, it } from "vitest";
import { IPC_ERROR_PREFIX } from "../../src/shared/ipc";
import { shortenDetail, toUiError } from "../../src/renderer/errors";

describe("renderer error decoding", () => {
  it("decodes structured IPC failures that crossed contextBridge", () => {
    const error = new Error(
      `${IPC_ERROR_PREFIX}${JSON.stringify({
        code: "unsupportedFormat",
        message: ".txt",
        detail: ".txt",
      })}`,
    );
    expect(toUiError(error)).toEqual({ code: "unsupportedFormat", message: ".txt", detail: ".txt" });
  });

  it("keeps ordinary Error objects usable", () => {
    expect(toUiError(new Error("boom"))).toEqual({ code: "unknown", message: "boom", detail: undefined });
    expect(toUiError("plain failure")).toEqual({ code: "unknown", message: "plain failure" });
  });

  it("shortens long technical details", () => {
    expect(shortenDetail("a\nb   c", 3)).toBe("a b…");
    expect(shortenDetail(undefined)).toBeUndefined();
  });
});
