import { describe, it, expect } from "vitest";
import {
  getLocalDateString,
  getLocalDayBoundaries,
  getSafeTimeZone,
  shiftLocalDate,
  getRecentLocalDateRange,
  isIsoTimestampWithinLocalDay,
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

  it("accepts UTC when passed explicitly and covers full 23h/25h DST transition days", () => {
    expect(getSafeTimeZone("UTC")).toBe("UTC");

    // Autumn DST fallback day in America/New_York (25 hours)
    expect(getLocalDayBoundaries("2026-11-01", "America/New_York")).toEqual({
      startIso: "2026-11-01T04:00:00.000Z",
      endIso: "2026-11-02T04:59:59.999Z",
    });

    // Spring DST forward day in America/New_York (23 hours)
    expect(getLocalDayBoundaries("2026-03-08", "America/New_York")).toEqual({
      startIso: "2026-03-08T05:00:00.000Z",
      endIso: "2026-03-09T03:59:59.999Z",
    });
  });

  it("matches Postgres +00:00 / offset timestamps at local midnight boundaries accurately", () => {
    // 2026-11-19 00:00:00 in Asia/Jakarta == 2026-11-18T17:00:00+00:00
    // Lexicographical compare fails because '+' (43) < '.' (46), whereas instant compare succeeds.
    expect(
      isIsoTimestampWithinLocalDay(
        "2026-11-18T17:00:00+00:00",
        "2026-11-19",
        "Asia/Jakarta"
      )
    ).toBe(true);
    expect(
      isIsoTimestampWithinLocalDay(
        "2026-11-19T00:00:00+07:00",
        "2026-11-19",
        "Asia/Jakarta"
      )
    ).toBe(true);
    expect(
      isIsoTimestampWithinLocalDay(
        "2026-11-18T16:59:59.999+00:00",
        "2026-11-19",
        "Asia/Jakarta"
      )
    ).toBe(false);
    expect(
      isIsoTimestampWithinLocalDay(
        "2026-11-19T16:59:59+00:00",
        "2026-11-19",
        "Asia/Jakarta"
      )
    ).toBe(true);
  });
});
