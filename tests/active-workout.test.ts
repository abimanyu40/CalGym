import { describe, expect, it } from "vitest";
import { formatClock } from "../src/lib/active-workout";

describe("formatClock", () => {
  it("formats seconds under an hour as MM:SS", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(5)).toBe("00:05");
    expect(formatClock(90)).toBe("01:30");
    expect(formatClock(3599)).toBe("59:59");
  });

  it("formats durations of an hour or more as H:MM:SS", () => {
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3665)).toBe("1:01:05");
    expect(formatClock(7322)).toBe("2:02:02");
  });
});
