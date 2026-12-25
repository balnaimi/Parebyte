import { describe, expect, it } from "vitest";
import { compareVersions, parseVersion } from "../../src/shared/version";

describe("version comparison", () => {
  it("orders release versions numerically and ignores a leading v", () => {
    expect(compareVersions("2.0.1", "2.1.0")).toBe(-1);
    expect(compareVersions("v2.1.0", "2.1.0")).toBe(0);
    expect(compareVersions("2.10.0", "2.9.0")).toBe(1);
    expect(compareVersions("3.0.0", "2.99.99")).toBe(1);
  });

  it("follows SemVer pre-release ordering", () => {
    expect(compareVersions("2.1.0-beta.1", "2.1.0")).toBe(-1);
    expect(compareVersions("2.1.0", "2.1.0-rc.1")).toBe(1);
    expect(compareVersions("2.1.0-beta.2", "2.1.0-beta.10")).toBe(-1);
    expect(compareVersions("2.1.0-beta", "2.1.0-beta.1")).toBe(-1);
    expect(compareVersions("2.1.0-alpha", "2.1.0-beta")).toBe(-1);
  });

  it("rejects invalid versions", () => {
    expect(compareVersions("2.1", "2.1.0")).toBeNull();
    expect(compareVersions("not-a-version", "2.1.0")).toBeNull();
    expect(parseVersion("2.1.0+build.7")).toEqual({
      major: 2,
      minor: 1,
      patch: 0,
      prerelease: [],
    });
  });
});
