import { describe, expect, it } from "vitest";
import {
  buildActiveWorkoutNotification,
  buildRestDoneNotification,
  computeEndedAtFromDurationSec,
  convertDraftBlocksUnit,
  formatClock,
  getLoggedDurationSec,
  type DraftExerciseBlock,
} from "../src/lib/active-workout";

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

  it("clamps invalid, negative, or non-finite seconds safely to 00:00", () => {
    expect(formatClock(-5)).toBe("00:00");
    expect(formatClock(Number.NaN)).toBe("00:00");
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});

describe("workout notification builders", () => {
  it("formats ongoing workout notification with duration and rest countdown", () => {
    expect(
      buildActiveWorkoutNotification({
        workoutName: "Push Day",
        elapsedSec: 754,
        restRemainingSec: 75,
        restRunning: true,
      })
    ).toEqual({
      title: "Push Day",
      body: "Duration: 12:34 | Rest: 01:15",
    });

    expect(
      buildActiveWorkoutNotification({
        workoutName: "",
        elapsedSec: 120,
        restRemainingSec: 30,
        restRunning: false,
      })
    ).toEqual({
      title: "Active Workout",
      body: "Duration: 02:00 | Rest: 00:30 (Paused)",
    });

    expect(
      buildActiveWorkoutNotification({
        workoutName: "Leg Day",
        elapsedSec: 300,
        restRemainingSec: 0,
        restRunning: false,
      })
    ).toEqual({
      title: "Leg Day",
      body: "Duration: 05:00 | Rest: Ready",
    });
  });

  it("formats rest finished notification with workout duration and rest timer duration", () => {
    expect(
      buildRestDoneNotification({
        workoutActive: true,
        workoutName: "Upper Strength",
        elapsedSec: 862,
        restDurationSec: 90,
      })
    ).toEqual({
      title: "Rest finished (Upper Strength)",
      body: "Duration: 14:22 | Rest: 01:30 done. Time for your next set.",
    });

    expect(
      buildRestDoneNotification({
        workoutActive: false,
        workoutName: "Workout Session",
        elapsedSec: 0,
        restDurationSec: 60,
      })
    ).toEqual({
      title: "Rest finished",
      body: "Rest: 01:00 done. Time for your next set.",
    });
  });
});

describe("edited session duration helpers", () => {
  it("computes logged duration in seconds and safely handles missing or inverted bounds", () => {
    expect(
      getLoggedDurationSec(
        "2026-11-15T10:00:00.000Z",
        "2026-11-15T10:45:23.000Z"
      )
    ).toBe(2723);
    expect(getLoggedDurationSec("2026-11-15T10:00:00.000Z", null)).toBe(0);
    expect(getLoggedDurationSec("2026-11-15T10:00:00.000Z", undefined)).toBe(0);
    expect(
      getLoggedDurationSec(
        "2026-11-15T10:30:00.000Z",
        "2026-11-15T10:00:00.000Z"
      )
    ).toBe(0);
    expect(getLoggedDurationSec("not-a-date", "2026-11-15T10:00:00.000Z")).toBe(
      0
    );
  });

  it("shifts startedAt forward by edited duration seconds and clamps negative durations", () => {
    expect(
      computeEndedAtFromDurationSec("2026-11-15T10:00:00.000Z", 45 * 60)
    ).toBe("2026-11-15T10:45:00.000Z");
    expect(
      computeEndedAtFromDurationSec("2026-11-15T10:00:00.000Z", -120)
    ).toBe("2026-11-15T10:00:00.000Z");

    const fallbackIso = computeEndedAtFromDurationSec("invalid", 600);
    expect(Number.isFinite(Date.parse(fallbackIso))).toBe(true);
  });
});

describe("convertDraftBlocksUnit", () => {
  it("converts weight and distance inputs cleanly and keeps empty fields untouched", () => {
    const blocks: DraftExerciseBlock[] = [
      {
        exercise_id: "bench",
        rest_sec: 90,
        sets: [
          {
            id: "s1",
            exercise_id: "bench",
            set_number: 1,
            original_weight_kg: 45.359237,
            original_weight_display: "45.4",
            weight_input: "45.4",
            reps_input: "8",
            duration_input: "",
            original_distance_km: null,
            original_distance_display: "",
            distance_input: "",
            completed: false,
            rest_sec: 90,
          },
          {
            id: "s2",
            exercise_id: "bench",
            set_number: 2,
            original_weight_kg: null,
            original_weight_display: "",
            weight_input: "60",
            reps_input: "10",
            duration_input: "",
            original_distance_km: 5,
            original_distance_display: "5",
            distance_input: "5",
            completed: true,
            rest_sec: 90,
          },
          {
            id: "s3",
            exercise_id: "bench",
            set_number: 3,
            original_weight_kg: null,
            original_weight_display: "",
            weight_input: "",
            reps_input: "",
            duration_input: "",
            original_distance_km: null,
            original_distance_display: "",
            distance_input: "",
            completed: false,
            rest_sec: 90,
          },
        ],
      },
    ];

    expect(convertDraftBlocksUnit(blocks, "kg", "kg")).toBe(blocks);

    const toLbs = convertDraftBlocksUnit(blocks, "kg", "lbs");
    expect(toLbs[0].sets[0].weight_input).toBe("100");
    expect(toLbs[0].sets[0].original_weight_kg).toBe(45.359237);
    expect(toLbs[0].sets[1].weight_input).toBe("132.3");
    expect(toLbs[0].sets[1].distance_input).toBe("3.1");
    expect(toLbs[0].sets[2].weight_input).toBe("");
    expect(toLbs[0].sets[2].distance_input).toBe("");

    const backToKg = convertDraftBlocksUnit(toLbs, "lbs", "kg");
    expect(backToKg[0].sets[0].weight_input).toBe("45.4");
    expect(backToKg[0].sets[1].weight_input).toBe("60");
    expect(backToKg[0].sets[1].distance_input).toBe("5");
  });
});
