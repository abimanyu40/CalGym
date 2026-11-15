"use client";

import React, { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Award, Calendar, Dumbbell, Utensils } from "lucide-react";
import {
  Card,
  Label,
  Select,
  StatusTag,
} from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import {
  formatReadableLocalDate,
  getLocalDateString,
  getRecentLocalDateRange,
} from "@/lib/dates";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
} from "@/lib/units";
import { calculateEpley1RM } from "@/lib/fitness";

// Lazy-load Recharts on /history with ssr: false to keep initial mobile bundle small
const LazyHistoryCharts = dynamic(
  () =>
    import("@/components/history-charts").then((mod) => mod.HistoryCharts),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        aria-busy="true"
        className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-xs font-medium text-[var(--text-secondary)]"
      >
        Loading interactive progression charts...
      </div>
    ),
  }
);

export default function HistoryPage() {
  const {
    profile,
    todayDateStr,
    exercises,
    foodLogs,
    workoutSessions,
    bodyMetrics,
  } = useCalGym();

  const weightUnit = profile.weight_unit;
  const distUnit = getPairedDistanceUnit(weightUnit);

  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const strengthExercises = useMemo(
    () => exercises.filter((e) => e.tracking_type === "strength"),
    [exercises]
  );
  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    strengthExercises[0]?.id ?? "10000000-0000-4000-8000-000000000001"
  );

  const exerciseMap = useMemo(() => {
    const m = new Map<string, (typeof exercises)[number]>();
    for (const ex of exercises) m.set(ex.id, ex);
    return m;
  }, [exercises]);

  const dateWindow = useMemo(
    () => getRecentLocalDateRange(todayDateStr, rangeDays),
    [todayDateStr, rangeDays]
  );

  const foodsByDate = useMemo(() => {
    const map = new Map<string, typeof foodLogs>();
    for (const f of foodLogs) {
      const list = map.get(f.log_date);
      if (list) list.push(f);
      else map.set(f.log_date, [f]);
    }
    return map;
  }, [foodLogs]);

  const weightByDate = useMemo(() => {
    const map = new Map<string, (typeof bodyMetrics)[number]>();
    for (const m of bodyMetrics) {
      map.set(m.log_date, m);
    }
    return map;
  }, [bodyMetrics]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, typeof workoutSessions>();
    for (const sess of workoutSessions) {
      const dateStr = getLocalDateString(
        new Date(sess.started_at),
        profile.timezone
      );
      const list = map.get(dateStr);
      if (list) list.push(sess);
      else map.set(dateStr, [sess]);
    }
    return map;
  }, [workoutSessions, profile.timezone]);

  const calorieChartData = useMemo(() => {
    return dateWindow.map((dateStr) => {
      const dayFoods = foodsByDate.get(dateStr) ?? [];
      const kcal = dayFoods.reduce((s, f) => s + f.calories_kcal, 0);
      return {
        date: dateStr,
        shortDate: dateStr.slice(5),
        calories_kcal: kcal,
        target_kcal: profile.calorie_target_kcal,
      };
    });
  }, [dateWindow, foodsByDate, profile.calorie_target_kcal]);

  const weightChartData = useMemo(() => {
    const startStr = dateWindow[0];
    const endStr = dateWindow[dateWindow.length - 1];
    return bodyMetrics
      .filter((m) => m.log_date >= startStr && m.log_date <= endStr)
      .map((m) => ({
        date: m.log_date,
        shortDate: m.log_date.slice(5),
        weight_display: formatWeightValue(m.weight_kg, weightUnit),
      }));
  }, [bodyMetrics, dateWindow, weightUnit]);

  const strengthChartData = useMemo(() => {
    const sessionsChronological = [...workoutSessions].sort((a, b) =>
      a.started_at.localeCompare(b.started_at)
    );

    const points: Array<{
      date: string;
      shortDate: string;
      max_weight: number;
      est_1rm: number;
      volume: number;
    }> = [];

    for (const sess of sessionsChronological) {
      const matching = sess.sets.filter(
        (s) =>
          s.completed &&
          s.exercise_id === selectedExerciseId &&
          typeof s.weight_kg === "number" &&
          typeof s.reps === "number"
      );
      if (matching.length === 0) continue;

      const localDate = getLocalDateString(
        new Date(sess.started_at),
        profile.timezone
      );
      let maxWeightKg = 0;
      let best1RmKg = 0;
      let volKg = 0;

      for (const s of matching) {
        const w = s.weight_kg ?? 0;
        const r = s.reps ?? 0;
        if (w > maxWeightKg) maxWeightKg = w;
        const e1rm = calculateEpley1RM(w, r);
        if (e1rm > best1RmKg) best1RmKg = e1rm;
        volKg += w * r;
      }

      points.push({
        date: localDate,
        shortDate: localDate.slice(5),
        max_weight: formatWeightValue(maxWeightKg, weightUnit),
        est_1rm: formatWeightValue(best1RmKg, weightUnit),
        volume: formatWeightValue(volKg, weightUnit),
      });
    }

    return points;
  }, [workoutSessions, selectedExerciseId, profile.timezone, weightUnit]);

  // All strength PR sets (V1 rule: PRs apply to strength exercises only)
  const strengthPrRecords = useMemo(() => {
    const records: Array<{
      id: string;
      exerciseName: string;
      weightKg: number;
      reps: number;
      est1RmKg: number;
      dateStr: string;
      startedAt: string;
    }> = [];

    for (const sess of workoutSessions) {
      const dateStr = getLocalDateString(
        new Date(sess.started_at),
        profile.timezone
      );
      for (const s of sess.sets) {
        const ex = exerciseMap.get(s.exercise_id);
        if (
          s.completed &&
          s.is_pr &&
          ex?.tracking_type === "strength" &&
          typeof s.weight_kg === "number" &&
          typeof s.reps === "number"
        ) {
          records.push({
            id: s.id,
            exerciseName: ex.name,
            weightKg: s.weight_kg,
            reps: s.reps,
            est1RmKg: calculateEpley1RM(s.weight_kg, s.reps),
            dateStr,
            startedAt: sess.started_at,
          });
        }
      }
    }
    return records.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [workoutSessions, exerciseMap, profile.timezone]);

  // Unified Daily Timeline grouped by user's local date
  const timelineDays = useMemo(() => {
    const datesSet = new Set<string>([
      ...foodsByDate.keys(),
      ...weightByDate.keys(),
      ...sessionsByDate.keys(),
    ]);

    return Array.from(datesSet).sort((a, b) => b.localeCompare(a));
  }, [foodsByDate, weightByDate, sessionsByDate]);

  const selectedExerciseName =
    exerciseMap.get(selectedExerciseId)?.name ?? "Barbell Bench Press";

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Progress & Unified Timeline
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
            Calorie adherence, body weight trend ({weightUnit}), and strength-only PR progression.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Chart date range"
            className="inline-flex rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] p-1 gap-1"
          >
            <button
              type="button"
              onClick={() => setRangeDays(7)}
              aria-pressed={rangeDays === 7}
              className={`min-h-[40px] rounded px-3 py-1 text-xs font-bold transition-[color,background-color,transform] duration-150 active:scale-[0.97] ${
                rangeDays === 7
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => setRangeDays(30)}
              aria-pressed={rangeDays === 30}
              className={`min-h-[40px] rounded px-3 py-1 text-xs font-bold transition-[color,background-color,transform] duration-150 active:scale-[0.97] ${
                rangeDays === 30
                  ? "bg-[var(--accent-primary)] text-white"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              }`}
            >
              Last 30 Days
            </button>
          </div>
        </div>
      </div>

      {/* Exercise filter for Strength Progression Chart */}
      <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3">
        <div>
          <Label htmlFor="history-exercise-select" className="mb-0 text-sm">
            Strength Progression Exercise
          </Label>
          <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
            Select any strength exercise to inspect Max Weight and Epley 1RM trends.
          </p>
        </div>
        <div className="w-full sm:w-72">
          <Select
            id="history-exercise-select"
            value={selectedExerciseId}
            onChange={(e) => setSelectedExerciseId(e.target.value)}
          >
            {strengthExercises.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name} ({ex.muscle_group})
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {/* Lazy-loaded Recharts */}
      <LazyHistoryCharts
        calorieData={calorieChartData}
        calorieTarget={profile.calorie_target_kcal}
        weightData={weightChartData}
        weightUnit={weightUnit}
        strengthData={strengthChartData}
        selectedExerciseName={selectedExerciseName}
      />

      {/* Strength PR Ledger (V1 rule: PR badges apply only to strength exercises) */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Strength Personal Records (PRs)
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Awarded when a completed strength set exceeds your historical best Epley 1RM.
            </p>
          </div>
          <StatusTag tone="success">
            <Award className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{strengthPrRecords.length} PRs Earned</span>
          </StatusTag>
        </div>

        {strengthPrRecords.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)] py-2">
            No strength PRs recorded yet. Complete a strength workout in the Gym tab to earn your first PR.
          </p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {strengthPrRecords.map((pr) => (
              <li
                key={pr.id}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] p-3 space-y-1 tabular-nums"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {pr.exerciseName}
                  </span>
                  <StatusTag tone="success">PR</StatusTag>
                </div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {formatDisplayNumber(
                    formatWeightValue(pr.weightKg, weightUnit)
                  )}{" "}
                  {weightUnit} x {pr.reps} reps
                </div>
                <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                  Est. 1RM:{" "}
                  {formatDisplayNumber(
                    formatWeightValue(pr.est1RmKg, weightUnit)
                  )}{" "}
                  {weightUnit} | {pr.dateStr}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Unified Daily Timeline */}
      <section aria-label="Unified daily timeline" className="space-y-3">
        <h2 className="text-lg font-bold text-[var(--text-primary)]">
          Unified Daily Timeline
          <span className="hidden sm:inline"> ({profile.timezone})</span>
        </h2>

        {timelineDays.length === 0 ? (
          <Card className="border-dashed text-center py-8 space-y-2">
            <Calendar
              className="h-7 w-7 mx-auto text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Your timeline is empty
            </h3>
            <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
              Meals, body weight weigh-ins, and completed strength or cardio workouts will appear here grouped by your local date.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {timelineDays.map((dateStr) => {
              const dayFoods = foodsByDate.get(dateStr) ?? [];
              const dayKcal = dayFoods.reduce(
                (s, f) => s + f.calories_kcal,
                0
              );
              const dayProtein = dayFoods.reduce((s, f) => s + f.protein_g, 0);
              const daySessions = sessionsByDate.get(dateStr) ?? [];
              const dayWeight = weightByDate.get(dateStr);

              return (
                <Card key={dateStr} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-[var(--text-primary)]">
                        {formatReadableLocalDate(dateStr)}
                      </span>
                      <span className="text-xs font-mono text-[var(--text-secondary)]">
                        ({dateStr})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 tabular-nums">
                      {dayWeight && (
                        <StatusTag tone="neutral">
                          Weight:{" "}
                          {formatDisplayNumber(
                            formatWeightValue(dayWeight.weight_kg, weightUnit)
                          )}{" "}
                          {weightUnit}
                        </StatusTag>
                      )}
                      <StatusTag
                        tone={
                          dayKcal <= profile.calorie_target_kcal
                            ? "success"
                            : "warning"
                        }
                      >
                        {dayKcal} / {profile.calorie_target_kcal} kcal (P:{" "}
                        {dayProtein.toFixed(0)}g)
                      </StatusTag>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="font-bold text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                        <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Nutrition ({dayFoods.length} items)</span>
                      </div>
                      {dayFoods.length === 0 ? (
                        <p className="text-[var(--text-secondary)]">
                          No meals logged on this day.
                        </p>
                      ) : (
                        <ul className="space-y-1 tabular-nums">
                          {dayFoods.map((f) => (
                            <li
                              key={f.id}
                              className="flex items-center justify-between"
                            >
                              <span className="text-[var(--text-primary)] truncate pr-2">
                                {f.name}
                              </span>
                              <span className="font-mono text-[var(--text-secondary)] shrink-0">
                                {f.calories_kcal} kcal
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="font-bold text-[var(--text-secondary)] inline-flex items-center gap-1.5">
                        <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Workouts ({daySessions.length} sessions)</span>
                      </div>
                      {daySessions.length === 0 ? (
                        <p className="text-[var(--text-secondary)]">
                          Rest day (no workout logged).
                        </p>
                      ) : (
                        <ul className="space-y-1 tabular-nums">
                          {daySessions.map((sess) => {
                            const cardioSets = sess.sets.filter(
                              (s) =>
                                exerciseMap.get(s.exercise_id)
                                  ?.tracking_type === "cardio"
                            );
                            const cardioDistKm = cardioSets.reduce(
                              (acc, s) => acc + (s.distance_km ?? 0),
                              0
                            );
                            return (
                              <li
                                key={sess.id}
                                className="flex items-center justify-between"
                              >
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {sess.name}
                                </span>
                                <span className="font-mono text-[var(--text-secondary)]">
                                  {sess.sets.length} sets
                                  {cardioDistKm > 0
                                    ? ` | ${formatDisplayNumber(
                                        formatDistanceValue(
                                          cardioDistKm,
                                          distUnit
                                        )
                                      )} ${distUnit}`
                                    : ""}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
