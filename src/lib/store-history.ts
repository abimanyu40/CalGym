import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExerciseItem } from "@/data/seed-exercises";
import { compareIsoTimestampsAsc, shiftLocalDate } from "@/lib/dates";
import type { ExerciseLastSessionSummary } from "@/lib/fitness";
import {
  buildBaselineLookupMaps,
  mergeBodyMetricsByDate,
  mergeFoodLogsById,
  mergeWorkoutSessionsById,
  parseExerciseBaselines,
} from "@/lib/store-sync";
import type {
  BodyMetricEntry,
  FoodLogEntry,
  WorkoutSessionEntry,
  WorkoutSetEntry,
} from "@/lib/store";

export type HistoryScope = "all" | "calories";

const MAX_SAFETY_PAGES = 50;

export async function fetchPagedRows<T>(params: {
  pageSize: number;
  maxPages?: number;
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string } | null }>;
}): Promise<{
  rows: T[];
  truncated: boolean;
  error: { code?: string; message?: string } | null;
}> {
  const maxPages = params.maxPages ?? MAX_SAFETY_PAGES;
  const rows: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const from = page * params.pageSize;
    const to = from + params.pageSize - 1;
    const { data, error } = await params.fetchPage(from, to);
    if (error) {
      return { rows, truncated: false, error };
    }
    const pageRows = data ?? [];
    rows.push(...pageRows);
    if (pageRows.length < params.pageSize) {
      return { rows, truncated: false, error: null };
    }
  }
  return { rows, truncated: true, error: null };
}

export async function fetchSetsForSessions(
  supabase: SupabaseClient,
  sessionIds: string[]
): Promise<{
  setsBySession: Map<string, WorkoutSetEntry[]>;
  error: { code?: string; message?: string } | null;
}> {
  const setsBySession = new Map<string, WorkoutSetEntry[]>();
  for (let i = 0; i < sessionIds.length; i += 100) {
    const chunk = sessionIds.slice(i, i + 100);
    const { data: chunkSets, error } = await supabase
      .from("workout_sets")
      .select("*")
      .in("session_id", chunk)
      .order("set_number", { ascending: true });
    if (error) {
      return { setsBySession, error };
    }
    for (const st of (chunkSets ?? []) as WorkoutSetEntry[]) {
      const bucket = setsBySession.get(st.session_id) ?? [];
      bucket.push(st);
      setsBySession.set(st.session_id, bucket);
    }
  }
  return { setsBySession, error: null };
}

export function normalizeFoodRows(rawRows: unknown[]): FoodLogEntry[] {
  return rawRows.map((raw) => {
    const f = raw as Record<string, unknown>;
    return {
      ...(f as unknown as FoodLogEntry),
      servings: Number(f.servings),
      calories_kcal: Number(f.calories_kcal),
      protein_g: Number(f.protein_g),
      carbs_g: Number(f.carbs_g),
      fat_g: Number(f.fat_g),
    };
  });
}

export function normalizeMetricRows(rawRows: unknown[]): BodyMetricEntry[] {
  return rawRows.map((raw) => {
    const m = raw as Record<string, unknown>;
    return {
      ...(m as unknown as BodyMetricEntry),
      weight_kg: Number(m.weight_kg),
      body_fat_pct:
        m.body_fat_pct !== null && m.body_fat_pct !== undefined
          ? Number(m.body_fat_pct)
          : null,
    };
  });
}

export function assembleWorkoutSessions(
  sessionMeta: Array<Omit<WorkoutSessionEntry, "sets">>,
  setsBySession: ReadonlyMap<string, WorkoutSetEntry[]>
): WorkoutSessionEntry[] {
  return sessionMeta.map((s) => ({
    id: s.id,
    user_id: s.user_id,
    template_id: s.template_id,
    name: s.name,
    started_at: s.started_at,
    ended_at: s.ended_at,
    notes: s.notes,
    sets: (setsBySession.get(s.id) ?? []).sort(
      (a, b) => a.set_number - b.set_number
    ),
  }));
}

export function findEarliestSessionStartedAt(
  sessions: ReadonlyArray<Pick<WorkoutSessionEntry, "started_at">>
): string | null {
  let earliest: string | null = null;
  for (const sess of sessions) {
    if (!earliest || compareIsoTimestampsAsc(sess.started_at, earliest) < 0) {
      earliest = sess.started_at;
    }
  }
  return earliest;
}

export interface HistoryRangeFetchResult {
  foods?: FoodLogEntry[];
  sessions?: WorkoutSessionEntry[];
  metrics?: BodyMetricEntry[];
  nextPriorBest1Rm?: Map<string, number>;
  nextHistoricalLast?: ReadonlyMap<string, ExerciseLastSessionSummary>;
  truncated: boolean;
  error?: { code?: string; message?: string };
  errorAction?: string;
}

export async function fetchHistoryRangeData(params: {
  supabase: SupabaseClient;
  normStart: string;
  normEnd: string;
  scope: HistoryScope;
  existingSessions: WorkoutSessionEntry[];
  allExercises: ExerciseItem[];
  currentPriorBest1Rm: ReadonlyMap<string, number>;
}): Promise<HistoryRangeFetchResult> {
  const {
    supabase,
    normStart,
    normEnd,
    scope,
    existingSessions,
    allExercises,
  } = params;
  const isFullHistory = normStart <= "1970-01-01";

  const foodResult = await fetchPagedRows<Record<string, unknown>>({
    pageSize: 1000,
    fetchPage: (from, to) =>
      supabase
        .from("food_logs")
        .select("*")
        .gte("log_date", normStart)
        .lte("log_date", normEnd)
        .order("created_at", { ascending: true })
        .range(from, to),
  });
  if (foodResult.error) {
    return {
      truncated: false,
      error: foodResult.error,
      errorAction: "Failed to load food history",
    };
  }
  const foods = normalizeFoodRows(foodResult.rows);

  if (scope === "calories") {
    return {
      foods,
      truncated: foodResult.truncated,
    };
  }

  const startBoundaryIso = `${shiftLocalDate(normStart, -1)}T00:00:00.000Z`;
  const endBoundaryIso = `${shiftLocalDate(normEnd, 1)}T23:59:59.999Z`;

  const [sessResult, metricsResult] = await Promise.all([
    fetchPagedRows<Omit<WorkoutSessionEntry, "sets">>({
      pageSize: 250,
      fetchPage: (from, to) =>
        supabase
          .from("workout_sessions")
          .select("*")
          .gte("started_at", startBoundaryIso)
          .lte("started_at", endBoundaryIso)
          .order("started_at", { ascending: false })
          .range(from, to),
    }),
    fetchPagedRows<Record<string, unknown>>({
      pageSize: 1000,
      fetchPage: (from, to) =>
        supabase
          .from("body_metrics")
          .select("*")
          .gte("log_date", normStart)
          .lte("log_date", normEnd)
          .order("log_date", { ascending: true })
          .range(from, to),
    }),
  ]);

  if (sessResult.error) {
    return {
      truncated: false,
      error: sessResult.error,
      errorAction: "Failed to load workout history",
    };
  }
  if (metricsResult.error) {
    return {
      truncated: false,
      error: metricsResult.error,
      errorAction: "Failed to load weigh-in history",
    };
  }

  const sessionIds = sessResult.rows.map((s) => s.id);
  const setsRes = await fetchSetsForSessions(supabase, sessionIds);
  if (setsRes.error) {
    return {
      truncated: false,
      error: setsRes.error,
      errorAction: "Failed to load workout set details",
    };
  }

  const fetchedSessions = assembleWorkoutSessions(
    sessResult.rows,
    setsRes.setsBySession
  );

  // Merge without recomputing PRs yet so we know the exact earliest loaded session timestamp.
  const byId = new Map<string, WorkoutSessionEntry>();
  for (const s of existingSessions) byId.set(s.id, s);
  for (const s of fetchedSessions) byId.set(s.id, s);
  const combinedRaw = Array.from(byId.values());

  let nextPriorBest1Rm: Map<string, number> = new Map(params.currentPriorBest1Rm);
  let nextHistoricalLast: ReadonlyMap<string, ExerciseLastSessionSummary> | undefined;

  if (isFullHistory && !sessResult.truncated) {
    nextPriorBest1Rm = new Map();
  } else {
    const earliestStartedAt =
      findEarliestSessionStartedAt(combinedRaw) ?? startBoundaryIso;
    const { data: baseData, error: baseErr } = await supabase.rpc(
      "get_exercise_baselines",
      { p_before_started_at: earliestStartedAt }
    );
    if (!baseErr && baseData) {
      const parsed = parseExerciseBaselines(baseData);
      const maps = buildBaselineLookupMaps(parsed);
      nextPriorBest1Rm = maps.priorBest1RmByExercise;
      nextHistoricalLast = maps.historicalLastByExercise;
    }
  }

  const sessions = mergeWorkoutSessionsById(
    existingSessions,
    fetchedSessions,
    allExercises,
    nextPriorBest1Rm
  );
  const metrics = normalizeMetricRows(metricsResult.rows);

  return {
    foods,
    sessions,
    metrics,
    nextPriorBest1Rm,
    nextHistoricalLast,
    truncated:
      foodResult.truncated || sessResult.truncated || metricsResult.truncated,
  };
}

export { mergeBodyMetricsByDate, mergeFoodLogsById };
