import { describe, it, expect } from "vitest";
import {
  buildLastExerciseSetsMap,
  calculateEpley1RM,
  calculateSessionStrengthVolumeKg,
  evaluateStrengthPRs,
  getCarryoverSetForIndex,
} from "@/lib/fitness";

describe("fitness module (Epley 1RM, volume, and strength-only PR detection)", () => {
  it("calculates Epley 1RM accurately for single and multiple reps", () => {
    expect(calculateEpley1RM(100, 1)).toBe(100);
    expect(calculateEpley1RM(100, 10)).toBeCloseTo(133.3333, 3);
    expect(calculateEpley1RM(0, 10)).toBe(0);
    expect(calculateEpley1RM(80, 0)).toBe(0);
  });

  it("calculates total session volume in kg for completed strength sets only", () => {
    const volume = calculateSessionStrengthVolumeKg([
      {
        exercise_id: "ex-1",
        tracking_type: "strength",
        weight_kg: 100,
        reps: 5,
        completed: true,
      },
      {
        exercise_id: "ex-1",
        tracking_type: "strength",
        weight_kg: 100,
        reps: 5,
        completed: false,
      },
      {
        exercise_id: "ex-2",
        tracking_type: "cardio",
        weight_kg: null,
        reps: null,
        duration_min: 20,
        distance_km: 3.5,
        completed: true,
      },
    ]);

    expect(volume).toBe(500);
  });

  it("flags PRs only on completed strength sets that beat historical best 1RM, never on cardio", () => {
    const evaluated = evaluateStrengthPRs([
      {
        id: "set-1",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 80,
        reps: 8,
        completed: true,
        created_at: "2026-11-10T10:00:00.000Z",
      },
      {
        id: "set-2",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 80,
        reps: 6,
        completed: true,
        created_at: "2026-11-12T10:00:00.000Z",
      },
      {
        id: "set-3",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 85,
        reps: 8,
        completed: true,
        created_at: "2026-11-15T10:00:00.000Z",
      },
      {
        id: "set-4",
        exercise_id: "run",
        tracking_type: "cardio",
        weight_kg: null,
        reps: null,
        duration_min: 30,
        distance_km: 6,
        completed: true,
        created_at: "2026-11-15T10:30:00.000Z",
      },
    ]);

    expect(evaluated.find((s) => s.id === "set-1")?.is_pr).toBe(true);
    expect(evaluated.find((s) => s.id === "set-2")?.is_pr).toBe(false);
    expect(evaluated.find((s) => s.id === "set-3")?.is_pr).toBe(true);
    expect(evaluated.find((s) => s.id === "set-4")?.is_pr).toBe(false);
  });

  it("picks completed sets from the newest workout session and carries them over per set", () => {
    const sessions = [
      {
        id: "older-session",
        name: "Push Day A",
        started_at: "2026-11-14T10:00:00.000Z",
        ended_at: "2026-11-14T10:45:00.000Z",
        sets: [
          {
            exercise_id: "bench",
            set_number: 1,
            weight_kg: 40,
            reps: 10,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
          {
            exercise_id: "squat",
            set_number: 1,
            weight_kg: 80,
            reps: 8,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
        ],
      },
      {
        id: "latest-session",
        name: "Push Day B",
        started_at: "2026-11-15T10:00:00+00:00",
        ended_at: "2026-11-15T10:50:00+00:00",
        sets: [
          // Intentionally out-of-order set_number to verify sorting
          {
            exercise_id: "bench",
            set_number: 2,
            weight_kg: 45,
            reps: 8,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
          {
            exercise_id: "bench",
            set_number: 1,
            weight_kg: 42.5,
            reps: 10,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
          {
            exercise_id: "bench",
            set_number: 3,
            weight_kg: 999,
            reps: 99,
            duration_min: null,
            distance_km: null,
            completed: false,
          },
          {
            exercise_id: "pushup",
            set_number: 1,
            weight_kg: 0,
            reps: 20,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
        ],
      },
    ];

    const map = buildLastExerciseSetsMap(sessions);

    const bench = map.get("bench");
    expect(bench?.session_name).toBe("Push Day B");
    expect(bench?.sets.length).toBe(2);
    expect(getCarryoverSetForIndex(bench, 0)?.weight_kg).toBe(42.5);
    expect(getCarryoverSetForIndex(bench, 0)?.reps).toBe(10);
    expect(getCarryoverSetForIndex(bench, 1)?.weight_kg).toBe(45);
    expect(getCarryoverSetForIndex(bench, 1)?.reps).toBe(8);
    // Extra sets fall back to the final completed set
    expect(getCarryoverSetForIndex(bench, 2)?.weight_kg).toBe(45);

    // Bodyweight 0 kg stays 0 and Squat still resolves from the older session
    expect(getCarryoverSetForIndex(map.get("pushup"), 0)?.weight_kg).toBe(0);
    expect(getCarryoverSetForIndex(map.get("squat"), 0)?.weight_kg).toBe(80);

    // Editing latest-session ignores it so reference comes from prior history
    const editedMap = buildLastExerciseSetsMap(sessions, "latest-session");
    expect(getCarryoverSetForIndex(editedMap.get("bench"), 0)?.weight_kg).toBe(40);
  });

  it("orders mixed timezone-offset and Z timestamps chronologically when computing strength PRs", () => {
    const evaluated = evaluateStrengthPRs([
      {
        id: "set-earlier-z",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 110,
        reps: 5,
        completed: true,
        // 10:01Z (lexicographically smaller than "17:00" below!)
        created_at: "2026-11-18T10:01:00.000Z",
      },
      {
        id: "set-earlier-offset",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 100,
        reps: 5,
        completed: true,
        // 17:00+07:00 == 10:00Z (happened 1 minute BEFORE set-earlier-z)
        created_at: "2026-11-18T17:00:00.000+07:00",
      },
    ]);

    expect(evaluated.find((s) => s.id === "set-earlier-offset")?.is_pr).toBe(true);
    expect(evaluated.find((s) => s.id === "set-earlier-z")?.is_pr).toBe(true);

    // If lighter set happened second chronologically, it must not get PR
    const reversedWeights = evaluateStrengthPRs([
      {
        id: "heavy-first-offset",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 120,
        reps: 5,
        completed: true,
        created_at: "2026-11-18T17:00:00.000+07:00",
      },
      {
        id: "light-second-z",
        exercise_id: "bench",
        tracking_type: "strength",
        weight_kg: 100,
        reps: 5,
        completed: true,
        created_at: "2026-11-18T10:01:00.000Z",
      },
    ]);
    expect(reversedWeights.find((s) => s.id === "heavy-first-offset")?.is_pr).toBe(true);
    expect(reversedWeights.find((s) => s.id === "light-second-z")?.is_pr).toBe(false);
  });
});
