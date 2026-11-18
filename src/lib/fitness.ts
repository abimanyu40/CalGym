import type { TrackingType } from "@/data/seed-exercises";
import { compareIsoTimestampsAsc } from "@/lib/dates";

// Epley formula: 1RM = weight * (1 + reps / 30) for reps > 1.
export function calculateEpley1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return 0;
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return weightKg * (1 + reps / 30);
}

interface SessionSetSummaryInput {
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

interface EvaluableSet {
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

type EvaluatedSet<T extends EvaluableSet> = T & {
  estimated_1rm_kg: number;
  is_pr: boolean;
};

// V1 rule: PR badges apply only to completed strength sets that exceed prior best 1RM.
export function evaluateStrengthPRs<T extends EvaluableSet>(
  setsInChronologicalOrder: T[],
  initialBest1RmByExercise?: ReadonlyMap<string, number>
): EvaluatedSet<T>[] {
  const best1RmByExercise = new Map<string, number>(initialBest1RmByExercise);

  const sorted = setsInChronologicalOrder.toSorted(
    (a, b) =>
      compareIsoTimestampsAsc(a.created_at, b.created_at) ||
      a.id.localeCompare(b.id)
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

export interface HistoricalWorkoutSet {
  exercise_id: string;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  duration_min: number | null;
  distance_km: number | null;
  completed: boolean;
}

interface HistoricalWorkoutSession {
  id: string;
  name: string;
  started_at: string;
  ended_at?: string | null;
  sets: HistoricalWorkoutSet[];
}

export interface ExerciseLastSessionSummary {
  session_id: string;
  session_name: string;
  sets: HistoricalWorkoutSet[];
}

function parseTimestampMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function compareSessionsNewestFirst(
  a: Pick<HistoricalWorkoutSession, "started_at" | "ended_at">,
  b: Pick<HistoricalWorkoutSession, "started_at" | "ended_at">
): number {
  const startDiff = parseTimestampMs(b.started_at) - parseTimestampMs(a.started_at);
  if (startDiff !== 0) return startDiff;
  return (
    parseTimestampMs(b.ended_at ?? b.started_at) -
    parseTimestampMs(a.ended_at ?? a.started_at)
  );
}

/**
 * Maps each exercise_id to its completed sets from the most recent finished session,
 * ordered by set_number ascending so the next workout matches set-by-set.
 */
export function buildLastExerciseSetsMap(
  sessions: HistoricalWorkoutSession[],
  excludeSessionId?: string | null,
  fallbackHistory?: ReadonlyMap<string, ExerciseLastSessionSummary>
): Map<string, ExerciseLastSessionSummary> {
  const result = new Map<string, ExerciseLastSessionSummary>();
  const orderedSessions = sessions.toSorted(compareSessionsNewestFirst);

  for (const sess of orderedSessions) {
    if (excludeSessionId && sess.id === excludeSessionId) continue;

    const groupedInSession = new Map<string, HistoricalWorkoutSet[]>();
    for (const s of sess.sets) {
      if (!s.completed) continue;
      if (result.has(s.exercise_id)) continue;
      const list = groupedInSession.get(s.exercise_id) ?? [];
      list.push(s);
      groupedInSession.set(s.exercise_id, list);
    }

    for (const [exerciseId, completedSets] of groupedInSession.entries()) {
      const sortedSets = completedSets.toSorted(
        (a, b) => a.set_number - b.set_number
      );
      result.set(exerciseId, {
        session_id: sess.id,
        session_name: sess.name,
        sets: sortedSets,
      });
    }
  }

  if (fallbackHistory) {
    for (const [exerciseId, summary] of fallbackHistory.entries()) {
      if (
        !result.has(exerciseId) &&
        (!excludeSessionId || summary.session_id !== excludeSessionId)
      ) {
        result.set(exerciseId, summary);
      }
    }
  }

  return result;
}

/**
 * Returns the previous set matching the 0-based index, or falls back to the
 * final completed set when adding extra sets beyond yesterday's count.
 */
export function getCarryoverSetForIndex(
  summary: ExerciseLastSessionSummary | undefined,
  setIndex: number
): HistoricalWorkoutSet | null {
  if (!summary || summary.sets.length === 0) return null;
  const clampedIdx = Math.max(0, setIndex);
  return summary.sets[clampedIdx] ?? summary.sets[summary.sets.length - 1];
}
