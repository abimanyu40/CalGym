import { describe, it, expect } from "vitest";
import {
  calculateEpley1RM,
  calculateSessionStrengthVolumeKg,
  evaluateStrengthPRs,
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
});
