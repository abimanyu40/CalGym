"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Award, Calendar, Dumbbell, Utensils } from "lucide-react";
import {
  Card,
  Label,
  Select,
  startDirectionalViewTransition,
  StatusTag,
  type NavDirection,
} from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import {
  compareIsoTimestampsAsc,
  formatReadableLocalDate,
  getLocalDateString,
  getRecentLocalDateRange,
  shiftLocalDate,
} from "@/lib/dates";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
} from "@/lib/units";
import {
  calculateEpley1RM,
  calculateSessionStrengthVolumeKg,
} from "@/lib/fitness";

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
        className="rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-xs font-medium text-[var(--text-secondary)]"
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
    historyTruncated,
    loadHistoryRange,
  } = useCalGym();

  const weightUnit = profile.weight_unit;
  const distUnit = getPairedDistanceUnit(weightUnit);

  const [historyTab, setHistoryTab] = useState<"calories" | "gym">("calories");
  const [tabTransition, setTabTransition] = useState<{
    dir: NavDirection;
    animateCss: boolean;
  }>({
    dir: "forward",
    animateCss: false,
  });

  const switchHistoryTab = (nextTab: "calories" | "gym") => {
    if (nextTab === historyTab) return;
    const dir: NavDirection = nextTab === "gym" ? "forward" : "backward";
    startDirectionalViewTransition(dir, (usedVt) => {
      setHistoryTab(nextTab);
      setTabTransition({ dir, animateCss: !usedVt });
    });
  };
  const [historyRange, setHistoryRange] = useState<"7d" | "30d" | "90d" | "all">(
    "7d"
  );
  const [loadingRange, setLoadingRange] = useState(false);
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

  const dateWindow = useMemo(() => {
    if (historyRange === "7d") return getRecentLocalDateRange(todayDateStr, 7);
    if (historyRange === "30d") return getRecentLocalDateRange(todayDateStr, 30);
    if (historyRange === "90d") return getRecentLocalDateRange(todayDateStr, 90);
    let earliest: string | null = null;
    for (const f of foodLogs) {
      if (!earliest || f.log_date < earliest) earliest = f.log_date;
    }
    for (const m of bodyMetrics) {
      if (!earliest || m.log_date < earliest) earliest = m.log_date;
    }
    for (const localDate of sessionsByDate.keys()) {
      if (!earliest || localDate < earliest) earliest = localDate;
    }
    if (!earliest || earliest >= todayDateStr) {
      return getRecentLocalDateRange(todayDateStr, 30);
    }
    const diffDays = Math.max(
      30,
      Math.round(
        (Date.parse(`${todayDateStr}T12:00:00Z`) -
          Date.parse(`${earliest}T12:00:00Z`)) /
          86_400_000
      ) + 1
    );
    return getRecentLocalDateRange(todayDateStr, diffDays);
  }, [historyRange, todayDateStr, foodLogs, bodyMetrics, sessionsByDate]);

  useEffect(() => {
    let active = true;
    const endTarget = todayDateStr;
    const startTarget =
      historyRange === "all"
        ? "1970-01-01"
        : historyRange === "7d"
          ? shiftLocalDate(endTarget, -6)
          : historyRange === "30d"
            ? shiftLocalDate(endTarget, -29)
            : shiftLocalDate(endTarget, -89);

    Promise.resolve()
      .then(() => {
        if (active) setLoadingRange(true);
        return loadHistoryRange(startTarget, endTarget);
      })
      .finally(() => {
        if (active) setLoadingRange(false);
      });

    return () => {
      active = false;
    };
  }, [historyRange, todayDateStr, loadHistoryRange]);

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

  const rangeStartStr = dateWindow[0];
  const rangeEndStr = dateWindow[dateWindow.length - 1];

  const calorieChartData = useMemo(() => {
    if (historyTab !== "calories") return [];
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
  }, [historyTab, dateWindow, foodsByDate, profile.calorie_target_kcal]);

  const weightChartData = useMemo(() => {
    if (historyTab !== "calories") return [];
    return bodyMetrics
      .filter((m) => m.log_date >= rangeStartStr && m.log_date <= rangeEndStr)
      .map((m) => ({
        date: m.log_date,
        shortDate: m.log_date.slice(5),
        weight_display: formatWeightValue(m.weight_kg, weightUnit),
      }));
  }, [historyTab, bodyMetrics, rangeStartStr, rangeEndStr, weightUnit]);

  const strengthChartData = useMemo(() => {
    if (historyTab !== "gym") return [];
    const sessionsChronological = workoutSessions.toSorted((a, b) =>
      compareIsoTimestampsAsc(a.started_at, b.started_at)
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
      if (
        historyRange !== "all" &&
        (localDate < rangeStartStr || localDate > rangeEndStr)
      ) {
        continue;
      }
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
  }, [
    historyTab,
    historyRange,
    rangeStartStr,
    rangeEndStr,
    workoutSessions,
    selectedExerciseId,
    profile.timezone,
    weightUnit,
  ]);

  // All strength PR sets (V1 rule: PRs apply to strength exercises only)
  const strengthPrRecords = useMemo(() => {
    if (historyTab !== "gym") return [];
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
      if (
        historyRange !== "all" &&
        (dateStr < rangeStartStr || dateStr > rangeEndStr)
      ) {
        continue;
      }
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
    return records.sort((a, b) =>
      compareIsoTimestampsAsc(b.startedAt, a.startedAt)
    );
  }, [
    historyTab,
    historyRange,
    rangeStartStr,
    rangeEndStr,
    workoutSessions,
    exerciseMap,
    profile.timezone,
  ]);

  const calorieDays = useMemo(() => {
    const datesSet = new Set<string>([
      ...foodsByDate.keys(),
      ...weightByDate.keys(),
    ]);
    return Array.from(datesSet)
      .filter(
        (d) =>
          historyRange === "all" || (d >= rangeStartStr && d <= rangeEndStr)
      )
      .sort((a, b) => b.localeCompare(a));
  }, [foodsByDate, weightByDate, historyRange, rangeStartStr, rangeEndStr]);

  const gymDays = useMemo(() => {
    return Array.from(sessionsByDate.keys())
      .filter(
        (d) =>
          historyRange === "all" || (d >= rangeStartStr && d <= rangeEndStr)
      )
      .sort((a, b) => b.localeCompare(a));
  }, [sessionsByDate, historyRange, rangeStartStr, rangeEndStr]);

  const selectedExerciseName =
    exerciseMap.get(selectedExerciseId)?.name ?? "Barbell Bench Press";

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            {historyTab === "calories"
              ? "Calorie Counter History"
              : "Gym & Strength History"}
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
            {historyTab === "calories"
              ? `Daily calorie adherence, macro totals, and body weight trend (${weightUnit}).`
              : `Strength 1RM progression, personal records, and logged workout sessions (${weightUnit}/${distUnit}).`}
          </p>
        </div>

        <div className="w-full sm:w-auto grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
          <div className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] p-1">
            <div
              role="tablist"
              aria-label="History sections"
              className="relative grid grid-cols-2"
            >
              <span
                aria-hidden="true"
                style={
                  {
                    "--tab-index": historyTab === "calories" ? 0 : 1,
                  } as React.CSSProperties
                }
                className="segmented-pill-2 pointer-events-none absolute inset-y-0 left-0 w-1/2 rounded-full bg-[var(--accent-primary)]"
              />
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "calories"}
                onClick={() => switchHistoryTab("calories")}
                className={`relative z-10 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold whitespace-nowrap transition-colors duration-200 ${
                  historyTab === "calories"
                    ? "text-white"
                    : "text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                }`}
              >
                <Utensils className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Calorie Counter</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={historyTab === "gym"}
                onClick={() => switchHistoryTab("gym")}
                className={`relative z-10 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-bold whitespace-nowrap transition-colors duration-200 ${
                  historyTab === "gym"
                    ? "text-white"
                    : "text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                }`}
              >
                <Dumbbell className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Gym</span>
              </button>
            </div>
          </div>

          <div className="rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] p-1">
            {(() => {
              const ranges = [
                { key: "7d" as const, label: "7D", aria: "Last 7 days" },
                { key: "30d" as const, label: "30D", aria: "Last 30 days" },
                { key: "90d" as const, label: "90D", aria: "Last 90 days" },
                { key: "all" as const, label: "All", aria: "All logged history" },
              ];
              const activeIndex = Math.max(
                0,
                ranges.findIndex((r) => r.key === historyRange)
              );
              return (
                <div
                  role="group"
                  aria-label="Chart and logbook history range"
                  className="relative grid grid-cols-4"
                >
                  <span
                    aria-hidden="true"
                    style={
                      {
                        "--tab-index": activeIndex,
                      } as React.CSSProperties
                    }
                    className="segmented-pill-4-inline pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full bg-[var(--accent-primary)]"
                  />
                  {ranges.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => setHistoryRange(r.key)}
                      aria-label={r.aria}
                      aria-pressed={historyRange === r.key}
                      className={`relative z-10 min-h-[40px] rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap transition-colors duration-200 ${
                        historyRange === r.key
                          ? "text-white"
                          : "text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
      </div>

      {(loadingRange || historyTruncated) && (
        <div className="flex flex-wrap items-center gap-2">
          {loadingRange && (
            <StatusTag tone="neutral">Loading older history...</StatusTag>
          )}
          {historyTruncated && (
            <StatusTag tone="warning">
              Window cap reached (up to 10,000 logs / 2,500 sessions on initial load, or 50,000 / 12,500 per range). Narrow the range for older entries.
            </StatusTag>
          )}
        </div>
      )}

      <div
        key={historyTab}
        data-nav-dir={tabTransition.dir}
        className={
          tabTransition.animateCss
            ? "page-directional-enter space-y-4 sm:space-y-6"
            : "space-y-4 sm:space-y-6"
        }
      >
      {historyTab === "calories" ? (
        <>
          <LazyHistoryCharts
            section="calories"
            calorieData={calorieChartData}
            calorieTarget={profile.calorie_target_kcal}
            weightData={weightChartData}
            weightUnit={weightUnit}
            strengthData={strengthChartData}
            selectedExerciseName={selectedExerciseName}
          />

          <section aria-label="Calorie counter daily timeline" className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Daily Calorie &amp; Weigh-In Log
              <span className="hidden sm:inline"> ({profile.timezone})</span>
            </h2>

            {calorieDays.length === 0 ? (
              <Card className="border-dashed text-center py-8 space-y-2">
                <Utensils
                  className="h-7 w-7 mx-auto text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  No calorie or weight logs yet
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  Logged meals and body weight weigh-ins will appear here grouped by your local date.
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {calorieDays.map((dateStr) => {
                  const dayFoods = foodsByDate.get(dateStr) ?? [];
                  const dayKcal = dayFoods.reduce(
                    (s, f) => s + f.calories_kcal,
                    0
                  );
                  const dayProtein = dayFoods.reduce((s, f) => s + f.protein_g, 0);
                  const dayCarbs = dayFoods.reduce((s, f) => s + f.carbs_g, 0);
                  const dayFat = dayFoods.reduce((s, f) => s + f.fat_g, 0);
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
                            {dayProtein.toFixed(0)}g | C: {dayCarbs.toFixed(0)}g | F:{" "}
                            {dayFat.toFixed(0)}g)
                          </StatusTag>
                        </div>
                      </div>

                      {dayFoods.length === 0 ? (
                        <p className="text-xs text-[var(--text-secondary)]">
                          Only body weight logged on this day.
                        </p>
                      ) : (
                        <ul className="space-y-1 text-xs tabular-nums">
                          {dayFoods.map((f) => (
                            <li
                              key={f.id}
                              className="flex items-center justify-between py-0.5"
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
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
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
            <div className="w-full sm:flex-1 sm:max-w-md">
              <Select
                id="history-exercise-select"
                value={selectedExerciseId}
                onChange={(e) => setSelectedExerciseId(e.target.value)}
              >
                {strengthExercises.map((ex) => (
                  <option
                    key={ex.id}
                    value={ex.id}
                    data-subtitle={`${ex.muscle_group} (${ex.equipment})`}
                  >
                    {ex.name}
                  </option>
                ))}
              </Select>
            </div>
          </Card>

          <LazyHistoryCharts
            section="gym"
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
              <ul className="divide-y divide-[var(--border-default)] tabular-nums">
                {strengthPrRecords.map((pr) => (
                  <li
                    key={pr.id}
                    className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <StatusTag tone="success">PR</StatusTag>
                      <span className="text-sm font-bold text-[var(--text-primary)] truncate">
                        {pr.exerciseName}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">
                        {formatDisplayNumber(
                          formatWeightValue(pr.weightKg, weightUnit)
                        )}{" "}
                        {weightUnit} x {pr.reps} reps
                      </span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        Est. 1RM:{" "}
                        {formatDisplayNumber(
                          formatWeightValue(pr.est1RmKg, weightUnit)
                        )}{" "}
                        {weightUnit} | {pr.dateStr}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <section aria-label="Gym workout history timeline" className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text-primary)]">
              Workout Session History
              <span className="hidden sm:inline"> ({profile.timezone})</span>
            </h2>

            {gymDays.length === 0 ? (
              <Card className="border-dashed text-center py-8 space-y-2">
                <Calendar
                  className="h-7 w-7 mx-auto text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  No workout history yet
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  Completed strength and cardio sessions will appear here grouped by your local date.
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {gymDays.map((dateStr) => {
                  const daySessions = sessionsByDate.get(dateStr) ?? [];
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
                        <StatusTag tone="accent">
                          {daySessions.length}{" "}
                          {daySessions.length === 1 ? "session" : "sessions"}
                        </StatusTag>
                      </div>

                      <ul className="space-y-2 text-xs tabular-nums">
                        {daySessions.map((sess) => {
                          const volumeKg = calculateSessionStrengthVolumeKg(
                            sess.sets.map((s) => ({
                              exercise_id: s.exercise_id,
                              tracking_type:
                                exerciseMap.get(s.exercise_id)?.tracking_type ??
                                "strength",
                              weight_kg: s.weight_kg,
                              reps: s.reps,
                              duration_min: s.duration_min,
                              distance_km: s.distance_km,
                              completed: s.completed,
                            }))
                          );
                          const cardioDistKm = sess.sets
                            .filter(
                              (s) =>
                                exerciseMap.get(s.exercise_id)?.tracking_type ===
                                "cardio"
                            )
                            .reduce((acc, s) => acc + (s.distance_km ?? 0), 0);
                          const prCount = sess.sets.filter((s) => s.is_pr).length;
                          return (
                            <li
                              key={sess.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-[var(--border-default)] last:border-none"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {sess.name}
                                </span>
                                {prCount > 0 && (
                                  <StatusTag tone="success">
                                    {prCount} PR
                                  </StatusTag>
                                )}
                              </div>
                              <span className="font-mono text-[var(--text-secondary)]">
                                {sess.sets.length} sets
                                {volumeKg > 0
                                  ? ` | ${formatDisplayNumber(
                                      formatWeightValue(volumeKg, weightUnit)
                                    )} ${weightUnit}`
                                  : ""}
                                {cardioDistKm > 0
                                  ? ` | ${formatDisplayNumber(
                                      formatDistanceValue(cardioDistKm, distUnit)
                                    )} ${distUnit}`
                                  : ""}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
      </div>
    </div>
  );
}
