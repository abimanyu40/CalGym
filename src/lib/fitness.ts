import type { TrackingType } from "@/data/seed-exercises";

// Epley formula: 1RM = weight * (1 + reps / 30) for reps > 1.
export function calculateEpley1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return 0;
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

export interface SessionSetSummaryInput {
  exercise_id: string;
  tracking_type: TrackingType;
  weight_kg?: number | null;
  reps?: number | null;
  duration_min?: number | null;
  distance_km?: number | null;
  completed: boolean;
}

export function calculateSessionStrengthVolumeKg(
  sets: SessionSetSummaryInput[]
): number {
  return sets.reduce((sum, s) => {
    if (
      !s.completed ||
      s.tracking_type !== "strength" ||
      typeof s.weight_kg !== "number" ||
      typeof s.reps !== "number" ||
      s.weight_kg <= 0 ||
      s.reps <= 0
    ) {
      return sum;
    }
    return sum + s.weight_kg * s.reps;
  }, 0);
}

export interface EvaluableSet {
  id: string;
  exercise_id: string;
  tracking_type: TrackingType;
  weight_kg?: number | null;
  reps?: number | null;
  duration_min?: number | null;
  distance_km?: number | null;
  completed: boolean;
  created_at: string;
}

export type EvaluatedSet<T extends EvaluableSet> = T & {
  estimated_1rm_kg: number;
  is_pr: boolean;
};

// V1 rule: PR badges apply only to completed strength sets that exceed prior best 1RM.
export function evaluateStrengthPRs<T extends EvaluableSet>(
  setsInChronologicalOrder: T[]
): EvaluatedSet<T>[] {
  const best1RmByExercise = new Map<string, number>();

  const sorted = [...setsInChronologicalOrder].sort((a, b) =>
    a.created_at.localeCompare(b.created_at)
  );

  const prById = new Map<string, { estimated_1rm_kg: number; is_pr: boolean }>();

  for (const s of sorted) {
    if (
      !s.completed ||
      s.tracking_type !== "strength" ||
      typeof s.weight_kg !== "number" ||
      typeof s.reps !== "number" ||
      s.weight_kg <= 0 ||
      s.reps <= 0
    ) {
      prById.set(s.id, { estimated_1rm_kg: 0, is_pr: false });
      continue;
    }

    const est1Rm = calculateEpley1RM(s.weight_kg, s.reps);
    const prevBest = best1RmByExercise.get(s.exercise_id) ?? 0;
    const isPr = est1Rm > prevBest + 1e-6;

    if (isPr) {
      best1RmByExercise.set(s.exercise_id, est1Rm);
    }

    prById.set(s.id, { estimated_1rm_kg: est1Rm, is_pr: isPr });
  }

  return setsInChronologicalOrder.map((s) => {
    const meta = prById.get(s.id) ?? { estimated_1rm_kg: 0, is_pr: false };
    return {
      ...s,
      estimated_1rm_kg: meta.estimated_1rm_kg,
      is_pr: meta.is_pr,
    };
  });
}
