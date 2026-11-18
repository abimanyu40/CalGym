import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SEED_EXERCISES } from "@/data/seed-exercises";
import { buildLastExerciseSetsMap } from "@/lib/fitness";
import { fetchHistoryRangeData } from "@/lib/store-history";
import {
  buildBaselineLookupMaps,
  buildWorkoutSessionRpcPayload,
  isMissingRpcError,
  mergeBodyMetricsByDate,
  mergeFoodLogsById,
  mergeWorkoutSessionsById,
  parseExerciseBaselines,
  recomputeSessionPRsWithBaselines,
} from "@/lib/store-sync";
import type { WorkoutSessionEntry } from "@/lib/store";

describe("store-sync helpers (baselines, PR seeding, RPC payload, and range merges)", () => {
  it("prevents false PR badges and preserves Last Session carryover across the 90-day cutoff", () => {
    const benchId = "10000000-0000-4000-8000-000000000001";
    const squatId = "10000000-0000-4000-8000-000000000014";

    const parsed = parseExerciseBaselines([
      {
        exercise_id: benchId,
        best_1rm_before_window: 140,
        last_session_id: "old-bench-session",
        last_session_name: "Heavy Bench (120 days ago)",
        last_started_at: "2026-07-01T10:00:00.000Z",
        last_sets: [
          {
            exercise_id: benchId,
            set_number: 1,
            weight_kg: 140,
            reps: 1,
            duration_min: null,
            distance_km: null,
            completed: true,
          },
        ],
      },
    ]);

    const { priorBest1RmByExercise, historicalLastByExercise } =
      buildBaselineLookupMaps(parsed);

    const recentSession: WorkoutSessionEntry = {
      id: "sess-1",
      user_id: "user-1",
      template_id: null,
      name: "Push Day",
      started_at: "2026-11-18T10:00:00.000Z",
      ended_at: "2026-11-18T11:00:00.000Z",
      notes: null,
      sets: [
        {
          id: "set-lighter",
          session_id: "sess-1",
          user_id: "user-1",
          exercise_id: benchId,
          set_number: 1,
          weight_kg: 100,
          reps: 5,
          duration_min: null,
          distance_km: null,
          completed: true,
          is_pr: true,
          created_at: "2026-11-18T10:15:00.000Z",
        },
        {
          id: "set-new-pr",
          session_id: "sess-1",
          user_id: "user-1",
          exercise_id: benchId,
          set_number: 2,
          weight_kg: 145,
          reps: 1,
          duration_min: null,
          distance_km: null,
          completed: true,
          is_pr: false,
          created_at: "2026-11-18T10:20:00.000Z",
        },
      ],
    };

    const evaluated = recomputeSessionPRsWithBaselines(
      [recentSession],
      SEED_EXERCISES,
      priorBest1RmByExercise
    );
    expect(evaluated[0].sets[0].is_pr).toBe(false);
    expect(evaluated[0].sets[1].is_pr).toBe(true);

    // Falls back to historical carryover for bench when editing or before recent sets exist
    const historyMap = buildLastExerciseSetsMap([], null, historicalLastByExercise);
    expect(historyMap.get(benchId)?.session_name).toBe("Heavy Bench (120 days ago)");
    expect(historyMap.get(benchId)?.sets[0].weight_kg).toBe(140);
    expect(historyMap.get(squatId)).toBeUndefined();
  });

  it("formats atomic workout RPC payloads and deduplicates paginated history merges", () => {
    const sess: WorkoutSessionEntry = {
      id: "11111111-1111-4111-8111-111111111111",
      user_id: "22222222-2222-4222-8222-222222222222",
      template_id: null,
      name: "Upper Body",
      started_at: "2026-11-18T08:00:00.000Z",
      ended_at: "2026-11-18T09:00:00.000Z",
      notes: "Strong session",
      sets: [
        {
          id: "33333333-3333-4333-8333-333333333333",
          session_id: "11111111-1111-4111-8111-111111111111",
          user_id: "22222222-2222-4222-8222-222222222222",
          exercise_id: "10000000-0000-4000-8000-000000000001",
          set_number: 1,
          weight_kg: 80,
          reps: 8,
          duration_min: null,
          distance_km: null,
          completed: true,
          is_pr: true,
          created_at: "2026-11-18T08:10:00.000Z",
        },
      ],
    };

    const payload = buildWorkoutSessionRpcPayload(sess);
    expect(payload.p_session_id).toBe(sess.id);
    expect(payload.p_sets).toHaveLength(1);
    expect(payload.p_sets[0].weight_kg).toBe(80);

    expect(isMissingRpcError({ code: "PGRST202", message: "missing" })).toBe(true);
    expect(isMissingRpcError({ code: "23505", message: "duplicate key" })).toBe(
      false
    );

    const foods = mergeFoodLogsById(
      [
        {
          id: "f1",
          user_id: "u1",
          log_date: "2026-11-18",
          meal_type: "breakfast",
          name: "Oats",
          servings: 1,
          calories_kcal: 300,
          protein_g: 10,
          carbs_g: 50,
          fat_g: 5,
          source: "manual",
          created_at: "2026-11-18T07:00:00.000Z",
        },
      ],
      [
        {
          id: "f1",
          user_id: "u1",
          log_date: "2026-11-18",
          meal_type: "breakfast",
          name: "Oats Updated",
          servings: 1,
          calories_kcal: 320,
          protein_g: 11,
          carbs_g: 52,
          fat_g: 6,
          source: "manual",
          created_at: "2026-11-18T07:00:00.000Z",
        },
      ]
    );
    expect(foods).toHaveLength(1);
    expect(foods[0].calories_kcal).toBe(320);

    const metrics = mergeBodyMetricsByDate(
      [
        {
          id: "m1",
          user_id: "u1",
          log_date: "2026-11-01",
          weight_kg: 75.5,
          body_fat_pct: null,
          created_at: "2026-11-01T07:00:00.000Z",
        },
      ],
      [
        {
          id: "m2",
          user_id: "u1",
          log_date: "2026-10-15",
          weight_kg: 76.2,
          body_fat_pct: null,
          created_at: "2026-10-15T07:00:00.000Z",
        },
      ]
    );
    expect(metrics.map((m) => m.log_date)).toEqual(["2026-10-15", "2026-11-01"]);

    const sessions = mergeWorkoutSessionsById([sess], [sess], SEED_EXERCISES);
    expect(sessions).toHaveLength(1);
  });

  it("orders food logs chronologically across mixed +07:00 and Z offsets on the same date", () => {
    const ordered = mergeFoodLogsById(
      [
        {
          id: "f-late-z",
          user_id: "u1",
          log_date: "2026-11-18",
          meal_type: "snack",
          name: "Second",
          servings: 1,
          calories_kcal: 150,
          protein_g: 5,
          carbs_g: 20,
          fat_g: 4,
          source: "manual",
          created_at: "2026-11-18T10:05:00.000Z",
        },
      ],
      [
        {
          id: "f-early-offset",
          user_id: "u1",
          log_date: "2026-11-18",
          meal_type: "breakfast",
          name: "First",
          servings: 1,
          calories_kcal: 300,
          protein_g: 15,
          carbs_g: 40,
          fat_g: 8,
          source: "manual",
          // 17:00+07:00 == 10:00Z (5 min earlier than f-late-z)
          created_at: "2026-11-18T17:00:00.000+07:00",
        },
      ]
    );
    expect(ordered.map((f) => f.id)).toEqual(["f-early-offset", "f-late-z"]);
  });

  it("fetches baselines at earliestStartedAt on partial history loads and honors calories scope isolation", async () => {
    const benchId = "10000000-0000-4000-8000-000000000001";
    const queriedTables: string[] = [];
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];

    const existingSession: WorkoutSessionEntry = {
      id: "sess-newer",
      user_id: "u1",
      template_id: null,
      name: "Newer Session",
      started_at: "2026-11-15T10:00:00.000Z",
      ended_at: "2026-11-15T11:00:00.000Z",
      notes: null,
      sets: [],
    };

    const mockSupabase = {
      from: (table: string) => {
        queriedTables.push(table);
        const makeRangeResult = () => {
          if (table === "food_logs") {
            return Promise.resolve({
              data: [
                {
                  id: "f1",
                  user_id: "u1",
                  log_date: "2026-11-01",
                  meal_type: "lunch",
                  name: "Steak",
                  servings: "1",
                  calories_kcal: "500",
                  protein_g: "45",
                  carbs_g: "0",
                  fat_g: "32",
                  source: "manual",
                  created_at: "2026-11-01T12:00:00.000Z",
                },
              ],
              error: null,
            });
          }
          if (table === "workout_sessions") {
            return Promise.resolve({
              data: [
                {
                  id: "sess-older",
                  user_id: "u1",
                  template_id: null,
                  name: "Older Session",
                  started_at: "2026-11-01T10:00:00.000Z",
                  ended_at: "2026-11-01T11:00:00.000Z",
                  notes: null,
                },
              ],
              error: null,
            });
          }
          if (table === "body_metrics") {
            return Promise.resolve({ data: [], error: null });
          }
          return Promise.resolve({ data: [], error: null });
        };

        const chain = {
          select: () => chain,
          gte: () => chain,
          lte: () => chain,
          in: () => chain,
          order: () =>
            table === "workout_sets"
              ? Promise.resolve({
                  data: [
                    {
                      id: "st-older",
                      session_id: "sess-older",
                      user_id: "u1",
                      exercise_id: benchId,
                      set_number: 1,
                      weight_kg: 100,
                      reps: 5,
                      duration_min: null,
                      distance_km: null,
                      completed: true,
                      is_pr: true,
                      created_at: "2026-11-01T10:15:00.000Z",
                    },
                  ],
                  error: null,
                })
              : chain,
          range: () => makeRangeResult(),
        };
        return chain;
      },
      rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        return {
          data: [
            {
              exercise_id: benchId,
              best_1rm_before_window: 140,
              last_session_id: "even-older",
              last_session_name: "Baseline Heavy Bench",
              last_started_at: "2026-10-01T10:00:00.000Z",
              last_sets: [],
            },
          ],
          error: null,
        };
      }),
    } as unknown as SupabaseClient;

    // 1. calories scope skips workouts, metrics, and baselines
    const calRes = await fetchHistoryRangeData({
      supabase: mockSupabase,
      normStart: "2026-10-31",
      normEnd: "2026-11-01",
      scope: "calories",
      existingSessions: [existingSession],
      allExercises: SEED_EXERCISES,
      currentPriorBest1Rm: new Map(),
    });
    expect(calRes.foods).toHaveLength(1);
    expect(calRes.sessions).toBeUndefined();
    expect(calRes.metrics).toBeUndefined();
    expect(queriedTables).toEqual(["food_logs"]);
    expect(rpcCalls).toHaveLength(0);

    // 2. all scope fetches baselines at earliestStartedAt and avoids false PR badges
    queriedTables.length = 0;
    const allRes = await fetchHistoryRangeData({
      supabase: mockSupabase,
      normStart: "2026-11-01",
      normEnd: "2026-11-18",
      scope: "all",
      existingSessions: [existingSession],
      allExercises: SEED_EXERCISES,
      currentPriorBest1Rm: new Map(),
    });
    expect(rpcCalls).toEqual([
      {
        fn: "get_exercise_baselines",
        args: { p_before_started_at: "2026-11-01T10:00:00.000Z" },
      },
    ]);
    const olderSess = allRes.sessions?.find((s) => s.id === "sess-older");
    expect(olderSess?.sets[0].is_pr).toBe(false);
    expect(allRes.nextPriorBest1Rm?.get(benchId)).toBe(140);
  });
});
