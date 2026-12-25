import { describe, expect, it } from "vitest";
import { formatBytes, formatRulerTime, formatTime, parseTime } from "../../src/shared/time";

describe("time formatting", () => {
  it("formats short and long durations", () => {
    expect(formatTime(0)).toBe("00:00.000");
    expect(formatTime(65.5)).toBe("01:05.500");
    expect(formatTime(3661.25)).toBe("01:01:01.250");
    expect(formatTime(1.9996)).toBe("00:02.000");
    expect(formatTime(-10)).toBe("00:00.000");
    expect(formatTime(5, { alwaysHours: true })).toBe("00:00:05.000");
  });

  it("formats ruler labels according to step", () => {
    expect(formatRulerTime(12.34, 1)).toBe("00:12");
    expect(formatRulerTime(12.34, 0.1)).toBe("00:12.3");
    expect(formatRulerTime(3651.02, 0.1)).toBe("1:00:51.0");
  });

  it("parses seconds, minutes and hours", () => {
    expect(parseTime("12.5")).toBe(12.5);
    expect(parseTime("01:05.500")).toBe(65.5);
    expect(parseTime("1:02:03.25")).toBe(3723.25);
    expect(parseTime(" 00:12.500 ")).toBe(12.5);
    expect(parseTime("")).toBeNull();
    expect(parseTime("abc")).toBeNull();
    expect(parseTime("1:75")).toBeNull();
    expect(parseTime("1:02:75")).toBeNull();
    expect(parseTime("1:2:3:4")).toBeNull();
    expect(parseTime("-1:00")).toBeNull();
  });

  it("formats byte sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.00 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.00 MB");
  });
});
