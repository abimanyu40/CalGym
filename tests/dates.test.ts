import { describe, it, expect } from "vitest";
import {
  getLocalDateString,
  getLocalDayBoundaries,
  shiftLocalDate,
  getRecentLocalDateRange,
  isValidTimeZone,
  getUtcOffsetLabel,
  formatTimezoneWithUtcOffset,
} from "@/lib/dates";

describe("dates module (IANA timezone local dates and day boundaries)", () => {
  it("resolves different local YYYY-MM-DD dates for the same UTC instant across timezones", () => {
    const instant = new Date("2026-11-15T20:30:00.000Z");
    // UTC+7 (Asia/Jakarta) -> 2026-11-16 03:30
    expect(getLocalDateString(instant, "Asia/Jakarta")).toBe("2026-11-16");
    // UTC-5 (America/New_York) -> 2026-11-15 15:30
    expect(getLocalDateString(instant, "America/New_York")).toBe("2026-11-15");
  });

  it("computes UTC ISO start and end boundaries for a local date in Asia/Jakarta", () => {
    const { startIso, endIso } = getLocalDayBoundaries(
      "2026-11-15",
      "Asia/Jakarta"
    );
    expect(startIso).toBe("2026-11-14T17:00:00.000Z");
    expect(endIso).toBe("2026-11-15T16:59:59.999Z");
  });

  it("shifts YYYY-MM-DD date strings accurately across month boundaries", () => {
    expect(shiftLocalDate("2026-11-01", -1)).toBe("2026-10-31");
    expect(shiftLocalDate("2026-11-15", 1)).toBe("2026-11-16");
  });

  it("builds an ordered list of N local dates ending on todayDateStr", () => {
    const range = getRecentLocalDateRange("2026-11-15", 7);
    expect(range).toHaveLength(7);
    expect(range[0]).toBe("2026-11-09");
    expect(range[6]).toBe("2026-11-15");
  });

  it("validates IANA timezone strings and rejects invalid names", () => {
    expect(isValidTimeZone("Asia/Jakarta")).toBe(true);
    expect(isValidTimeZone("Invalid/Zone_Name")).toBe(false);
  });

  it("formats Asia/Jakarta with UTC+7 offset label", () => {
    expect(getUtcOffsetLabel("Asia/Jakarta")).toBe("UTC+7");
    expect(formatTimezoneWithUtcOffset("Asia/Jakarta")).toBe(
      "UTC+7 (Asia/Jakarta)"
    );
  });
});
