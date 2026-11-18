import type { ExerciseItem, TrackingType } from "@/data/seed-exercises";
import { compareIsoTimestampsAsc } from "@/lib/dates";
import {
  compareSessionsNewestFirst,
  evaluateStrengthPRs,
  type ExerciseLastSessionSummary,
  type HistoricalWorkoutSet,
} from "@/lib/fitness";
import type {
  BodyMetricEntry,
  FoodLogEntry,
  WorkoutSessionEntry,
  WorkoutSetEntry,
} from "@/lib/store";

interface ExerciseBaselineRow {
  exercise_id: string;
  best_1rm_before_window: number;
  last_session_id: string | null;
  last_session_name: string | null;
  last_started_at: string | null;
  last_sets: HistoricalWorkoutSet[];
}

export function isMissingRpcError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

export function parseExerciseBaselines(rawRows: unknown): ExerciseBaselineRow[] {
  if (!Array.isArray(rawRows)) return [];
  const parsed: ExerciseBaselineRow[] = [];
  for (const row of rawRows) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    if (typeof r.exercise_id !== "string") continue;
    const rawSets = Array.isArray(r.last_sets) ? r.last_sets : [];
    const lastSets: HistoricalWorkoutSet[] = [];
    for (const s of rawSets) {
      if (!s || typeof s !== "object") continue;
      const st = s as Record<string, unknown>;
      lastSets.push({
        exercise_id:
          typeof st.exercise_id === "string" ? st.exercise_id : r.exercise_id,
        set_number: Number(st.set_number) || lastSets.length + 1,
        weight_kg:
          st.weight_kg !== null && st.weight_kg !== undefined
            ? Number(st.weight_kg)
            : null,
        reps:
          st.reps !== null && st.reps !== undefined ? Number(st.reps) : null,
        duration_min:
          st.duration_min !== null && st.duration_min !== undefined
            ? Number(st.duration_min)
            : null,
        distance_km:
          st.distance_km !== null && st.distance_km !== undefined
            ? Number(st.distance_km)
            : null,
        completed: Boolean(st.completed ?? true),
      });
    }
    parsed.push({
      exercise_id: r.exercise_id,
      best_1rm_before_window: Number(r.best_1rm_before_window) || 0,
      last_session_id:
        typeof r.last_session_id === "string" ? r.last_session_id : null,
      last_session_name:
        typeof r.last_session_name === "string" ? r.last_session_name : null,
      last_started_at:
        typeof r.last_started_at === "string" ? r.last_started_at : null,
      last_sets: lastSets,
    });
  }
  return parsed;
}

export function buildBaselineLookupMaps(baselines: ExerciseBaselineRow[]): {
  priorBest1RmByExercise: Map<string, number>;
  historicalLastByExercise: Map<string, ExerciseLastSessionSummary>;
} {
  const priorBest1RmByExercise = new Map<string, number>();
  const historicalLastByExercise = new Map<string, ExerciseLastSessionSummary>();

  for (const row of baselines) {
    if (row.best_1rm_before_window > 0) {
      priorBest1RmByExercise.set(row.exercise_id, row.best_1rm_before_window);
    }
    if (row.last_session_id && row.last_sets.length > 0) {
      historicalLastByExercise.set(row.exercise_id, {
        session_id: row.last_session_id,
        session_name: row.last_session_name || "Previous Workout",
        sets: row.last_sets,
      });
    }
  }

  return { priorBest1RmByExercise, historicalLastByExercise };
}

export function recomputeSessionPRsWithBaselines(
  sessions: WorkoutSessionEntry[],
  allExercises: ExerciseItem[],
  priorBest1RmByExercise?: ReadonlyMap<string, number>
): WorkoutSessionEntry[] {
  const trackingMap = new Map<string, TrackingType>();
  for (const ex of allExercises) {
    trackingMap.set(ex.id, ex.tracking_type);
  }

  const flatSets = sessions.flatMap((sess) =>
    sess.sets.map((s) => ({
      ...s,
      tracking_type: trackingMap.get(s.exercise_id) ?? "strength",
    }))
  );

  const evaluated = evaluateStrengthPRs(flatSets, priorBest1RmByExercise);
  const prLookup = new Map<string, boolean>();
  for (const item of evaluated) {
    prLookup.set(item.id, item.is_pr);
  }

  return sessions.map((sess) => ({
    ...sess,
    sets: sess.sets.map((s) => ({
      ...s,
      is_pr: prLookup.get(s.id) ?? false,
    })),
  }));
}

export function buildWorkoutSessionRpcPayload(session: WorkoutSessionEntry) {
  return {
    p_session_id: session.id,
    p_template_id: session.template_id,
    p_name: session.name,
    p_started_at: session.started_at,
    p_ended_at: session.ended_at,
    p_notes: session.notes,
    p_sets: session.sets.map((s: WorkoutSetEntry) => ({
      id: s.id,
      exercise_id: s.exercise_id,
      set_number: s.set_number,
      weight_kg: s.weight_kg,
      reps: s.reps,
      duration_min: s.duration_min,
      distance_km: s.distance_km,
      completed: s.completed,
      is_pr: s.is_pr,
      created_at: s.created_at,
    })),
  };
}

export function mergeFoodLogsById(
  existing: FoodLogEntry[],
  incoming: FoodLogEntry[]
): FoodLogEntry[] {
  const byId = new Map<string, FoodLogEntry>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  return Array.from(byId.values()).sort(
    (a, b) =>
      a.log_date.localeCompare(b.log_date) ||
      compareIsoTimestampsAsc(a.created_at, b.created_at)
  );
}

export function mergeWorkoutSessionsById(
  existing: WorkoutSessionEntry[],
  incoming: WorkoutSessionEntry[],
  allExercises: ExerciseItem[],
  priorBest1RmByExercise?: ReadonlyMap<string, number>
): WorkoutSessionEntry[] {
  const byId = new Map<string, WorkoutSessionEntry>();
  for (const s of existing) byId.set(s.id, s);
  for (const s of incoming) byId.set(s.id, s);
  const merged = Array.from(byId.values()).sort(compareSessionsNewestFirst);
  return recomputeSessionPRsWithBaselines(
    merged,
    allExercises,
    priorBest1RmByExercise
  );
}

export function mergeBodyMetricsByDate(
  existing: BodyMetricEntry[],
  incoming: BodyMetricEntry[]
): BodyMetricEntry[] {
  const byDate = new Map<string, BodyMetricEntry>();
  for (const m of existing) byDate.set(m.log_date, m);
  for (const m of incoming) byDate.set(m.log_date, m);
  return Array.from(byDate.values()).sort((a, b) =>
    a.log_date.localeCompare(b.log_date)
  );
}
