"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Camera,
  Plus,
  Dumbbell,
  Scale,
  Award,
  CheckCircle2,
  Utensils,
} from "lucide-react";
import {
  Button,
  Card,
  Input,
  Label,
  ModalDialog,
  StatusTag,
} from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import {
  formatReadableLocalDate,
  getLocalDayBoundaries,
} from "@/lib/dates";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
  lbsToKg,
} from "@/lib/units";
import { calculateSessionStrengthVolumeKg } from "@/lib/fitness";

export default function TodayDashboardPage() {
  const {
    profile,
    todayDateStr,
    exercises,
    foodLogs,
    workoutSessions,
    bodyMetrics,
    addBodyMetric,
  } = useCalGym();

  const weightUnit = profile.weight_unit;
  const distUnit = getPairedDistanceUnit(weightUnit);

  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false);
  const [weightInput, setWeightInput] = useState("");
  const [bodyFatInput, setBodyFatInput] = useState("");
  const [weightError, setWeightError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Today's food logs
  const todayFoods = useMemo(
    () => foodLogs.filter((f) => f.log_date === todayDateStr),
    [foodLogs, todayDateStr]
  );

  const consumedKcal = todayFoods.reduce((s, f) => s + f.calories_kcal, 0);
  const consumedProtein = todayFoods.reduce((s, f) => s + f.protein_g, 0);
  const consumedCarbs = todayFoods.reduce((s, f) => s + f.carbs_g, 0);
  const consumedFat = todayFoods.reduce((s, f) => s + f.fat_g, 0);
  const remainingKcal = profile.calorie_target_kcal - consumedKcal;

  // Today's workout sessions filtered by user's local timezone day boundaries
  const todayWorkouts = useMemo(() => {
    const { startIso, endIso } = getLocalDayBoundaries(
      todayDateStr,
      profile.timezone
    );
    return workoutSessions.filter(
      (sess) => sess.started_at >= startIso && sess.started_at <= endIso
    );
  }, [workoutSessions, todayDateStr, profile.timezone]);

  const exerciseMap = useMemo(() => {
    const m = new Map<string, (typeof exercises)[number]>();
    for (const ex of exercises) m.set(ex.id, ex);
    return m;
  }, [exercises]);

  const workoutSummary = useMemo(() => {
    let strengthSets = 0;
    let cardioMinutes = 0;
    let cardioDistanceKm = 0;
    let prCount = 0;

    const allEvaluableSets = todayWorkouts.flatMap((sess) =>
      sess.sets.map((s) => {
        const ex = exerciseMap.get(s.exercise_id);
        const tType = ex?.tracking_type ?? "strength";
        if (s.completed) {
          if (tType === "strength") {
            strengthSets += 1;
            if (s.is_pr) prCount += 1;
          } else {
            cardioMinutes += s.duration_min ?? 0;
            cardioDistanceKm += s.distance_km ?? 0;
          }
        }
        return {
          exercise_id: s.exercise_id,
          tracking_type: tType,
          weight_kg: s.weight_kg,
          reps: s.reps,
          duration_min: s.duration_min,
          distance_km: s.distance_km,
          completed: s.completed,
        };
      })
    );

    const totalVolumeKg = calculateSessionStrengthVolumeKg(allEvaluableSets);

    return {
      sessionCount: todayWorkouts.length,
      strengthSets,
      totalVolumeKg,
      cardioMinutes,
      cardioDistanceKm,
      prCount,
    };
  }, [todayWorkouts, exerciseMap]);

  const latestBodyMetric =
    bodyMetrics.length > 0 ? bodyMetrics[bodyMetrics.length - 1] : null;

  const openWeightModal = () => {
    setWeightError(null);
    if (latestBodyMetric) {
      setWeightInput(
        formatDisplayNumber(
          formatWeightValue(latestBodyMetric.weight_kg, weightUnit)
        )
      );
      setBodyFatInput(
        latestBodyMetric.body_fat_pct !== null
          ? String(latestBodyMetric.body_fat_pct)
          : ""
      );
    } else {
      setWeightInput(weightUnit === "lbs" ? "165" : "75");
      setBodyFatInput("");
    }
    setIsWeightModalOpen(true);
  };

  const handleSaveWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setWeightError(null);

    const parsedWeight = Number(weightInput);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      setWeightError("Enter a valid body weight greater than 0.");
      return;
    }

    const canonicalKg =
      weightUnit === "lbs" ? lbsToKg(parsedWeight) : parsedWeight;
    if (canonicalKg <= 0 || canonicalKg >= 500) {
      setWeightError("Enter a realistic body weight under 500 kg.");
      return;
    }

    let parsedBf: number | null = null;
    if (bodyFatInput.trim()) {
      const n = Number(bodyFatInput);
      if (!Number.isFinite(n) || n < 2 || n > 75) {
        setWeightError("Body fat percentage must be between 2% and 75%.");
        return;
      }
      parsedBf = n;
    }

    await addBodyMetric({
      log_date: todayDateStr,
      weight_kg: canonicalKg,
      body_fat_pct: parsedBf,
    });

    setIsWeightModalOpen(false);
    setSavedNotice(
      `Logged ${formatDisplayNumber(
        formatWeightValue(canonicalKg, weightUnit)
      )} ${weightUnit} for ${todayDateStr}.`
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Today&apos;s Training & Macro Ledger
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {formatReadableLocalDate(todayDateStr)}
            <span className="hidden sm:inline">
              {" "}
              ({todayDateStr} in {profile.timezone})
            </span>
          </p>
        </div>

        {/* 4 Primary Quick Actions */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <Link
            href="/calories"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Snap Photo</span>
            <span className="hidden sm:inline">Snap Meal Photo (AI)</span>
          </Link>

          <Link
            href="/calories"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--border-default)]"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Log Food</span>
          </Link>

          <Link
            href="/gym"
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] px-3 py-2 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--border-default)]"
          >
            <Dumbbell className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Start Workout</span>
          </Link>

          <Button variant="outline" size="sm" onClick={openWeightModal}>
            <Scale className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">Log Weight</span>
            <span className="hidden sm:inline">Log Body Weight</span>
          </Button>
        </div>
      </div>

      {savedNotice && (
        <div
          role="status"
          className="rounded-md border border-[var(--status-success)] bg-[var(--status-success-bg)] p-3 text-xs font-medium text-[var(--status-success)] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setSavedNotice(null)}
            className="underline font-semibold px-2 py-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Focal Point: Fixed Daily Calorie Budget */}
      <Card className="space-y-4 border-[var(--border-strong)]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Remaining Fixed Daily Food Budget
            </p>
            <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
              <span className="text-4xl font-black text-[var(--text-primary)]">
                {remainingKcal >= 0 ? remainingKcal : 0}
              </span>
              <span className="text-sm font-semibold text-[var(--text-secondary)]">
                kcal left of {profile.calorie_target_kcal} kcal target
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Consumed today:{" "}
              <strong className="tabular-nums text-[var(--text-primary)]">
                {consumedKcal} kcal
              </strong>
              <span className="hidden sm:inline">
                . Workouts never add calories back to this food target.
              </span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            {remainingKcal >= 0 ? (
              <StatusTag tone="success">Within Daily Budget</StatusTag>
            ) : (
              <StatusTag tone="danger">
                Over Budget by {Math.abs(remainingKcal)} kcal
              </StatusTag>
            )}
            {latestBodyMetric && (
              <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
                Body Weight:{" "}
                {formatDisplayNumber(
                  formatWeightValue(latestBodyMetric.weight_kg, weightUnit)
                )}{" "}
                {weightUnit} ({latestBodyMetric.log_date})
              </span>
            )}
          </div>
        </div>

        {/* Calorie bar */}
        <div className="h-3 w-full rounded bg-[var(--bg-muted)] overflow-hidden border border-[var(--border-default)]">
          <div
            className="progress-fill h-full bg-[var(--accent-primary)]"
            style={{
              width: `${Math.min(
                100,
                Math.round((consumedKcal / profile.calorie_target_kcal) * 100)
              )}%`,
            }}
          />
        </div>

        {/* 3 Macro Progress Bars */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-1">
          {[
            {
              label: "Protein",
              shortLabel: "Protein",
              current: consumedProtein,
              target: profile.protein_target_g,
            },
            {
              label: "Carbohydrates",
              shortLabel: "Carbs",
              current: consumedCarbs,
              target: profile.carbs_target_g,
            },
            {
              label: "Dietary Fat",
              shortLabel: "Fat",
              current: consumedFat,
              target: profile.fat_target_g,
            },
          ].map((macro) => {
            const pct =
              macro.target > 0
                ? Math.min(100, Math.round((macro.current / macro.target) * 100))
                : 0;
            return (
              <div
                key={macro.label}
                className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-2 sm:p-3 space-y-1.5 sm:space-y-2 tabular-nums"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] sm:text-xs gap-0.5">
                  <span className="font-bold text-[var(--text-primary)]">
                    <span className="sm:hidden">{macro.shortLabel}</span>
                    <span className="hidden sm:inline">{macro.label}</span>
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">
                      {macro.current.toFixed(1)}g
                    </strong>{" "}
                    / {macro.target}g
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-[var(--bg-surface)] overflow-hidden border border-[var(--border-default)]">
                  <div
                    className="progress-fill h-full bg-[var(--accent-primary)]"
                    style={{ width: `${pct}%`, animationDelay: "120ms" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Asymmetric 2-Column Split (RHYTHM 2): Today's Workout Summary vs Today's Meal Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Today's Gym & Cardio Summary */}
        <Card className="lg:col-span-7 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Today&apos;s Gym & Cardio Output
                </h2>
                <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
                  Filtered by your local day boundaries in {profile.timezone}
                </p>
              </div>
              <Link
                href="/gym"
                className="text-xs font-bold text-[var(--accent-primary)] underline py-2 px-2"
              >
                Open Gym Logger
              </Link>
            </div>

            {workoutSummary.sessionCount === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--border-strong)] p-5 text-center space-y-2">
                <Dumbbell
                  className="h-6 w-6 mx-auto text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  No workout logged for {todayDateStr} yet
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                  Start a strength routine (Push, Pull, Legs) or log a cardio session in the Gym tab.
                </p>
                <div className="pt-1">
                  <Link
                    href="/gym"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Dumbbell className="h-4 w-4" aria-hidden="true" />
                    <span>Log Today&apos;s Workout</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Completed Sets
                    </div>
                    <div className="mt-1 text-lg font-black text-[var(--text-primary)]">
                      {workoutSummary.strengthSets}
                    </div>
                  </div>

                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Strength Volume
                    </div>
                    <div className="mt-1 text-lg font-black text-[var(--text-primary)]">
                      {formatDisplayNumber(
                        formatWeightValue(
                          workoutSummary.totalVolumeKg,
                          weightUnit
                        )
                      )}{" "}
                      <span className="text-xs font-normal">{weightUnit}</span>
                    </div>
                  </div>

                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Cardio Duration
                    </div>
                    <div className="mt-1 text-lg font-black text-[var(--text-primary)]">
                      {workoutSummary.cardioMinutes}{" "}
                      <span className="text-xs font-normal">min</span>
                    </div>
                  </div>

                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Cardio Distance
                    </div>
                    <div className="mt-1 text-lg font-black text-[var(--text-primary)]">
                      {formatDisplayNumber(
                        formatDistanceValue(
                          workoutSummary.cardioDistanceKm,
                          distUnit
                        )
                      )}{" "}
                      <span className="text-xs font-normal">{distUnit}</span>
                    </div>
                  </div>
                </div>

                <ul className="divide-y divide-[var(--border-default)]">
                  {todayWorkouts.map((sess) => {
                    const prs = sess.sets.filter((s) => s.is_pr).length;
                    return (
                      <li
                        key={sess.id}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-sm font-bold text-[var(--text-primary)]">
                            {sess.name}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                            {sess.sets.length} completed sets
                          </div>
                        </div>
                        {prs > 0 && (
                          <StatusTag tone="success">
                            <Award className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{prs} PR</span>
                          </StatusTag>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </Card>

        {/* Right 5 cols: Today's Nutrition Entries */}
        <Card className="lg:col-span-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Today&apos;s Logged Meals
                </h2>
                <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                  {todayFoods.length} item{todayFoods.length === 1 ? "" : "s"} ({consumedKcal} kcal)
                </p>
              </div>
              <Link
                href="/calories"
                className="text-xs font-bold text-[var(--accent-primary)] underline py-2 px-2"
              >
                Manage Meals
              </Link>
            </div>

            {todayFoods.length === 0 ? (
              <div className="rounded-md border border-dashed border-[var(--border-strong)] p-5 text-center space-y-2">
                <Utensils
                  className="h-6 w-6 mx-auto text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  No meals logged today
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Snap a meal photo with AI or add your first meal in the Calories tab.
                </p>
                <div className="pt-1">
                  <Link
                    href="/calories"
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Log Today&apos;s First Meal</span>
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-default)]">
                {todayFoods.slice(0, 6).map((item) => (
                  <li
                    key={item.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--text-primary)] block truncate">
                        {item.name}
                      </span>
                      <span className="uppercase font-mono text-[10px] text-[var(--text-secondary)]">
                        {item.meal_type}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums shrink-0">
                      {item.calories_kcal} kcal
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* Quick Body Weight Modal */}
      <ModalDialog
        isOpen={isWeightModalOpen}
        onClose={() => setIsWeightModalOpen(false)}
        title={`Log Body Weight (${todayDateStr})`}
        description={`Stored at full precision in kg and displayed in ${weightUnit} rounded to 1 decimal place.`}
      >
        <form onSubmit={handleSaveWeight} className="space-y-4" noValidate>
          {weightError && (
            <p
              role="alert"
              className="text-xs font-semibold text-[var(--status-danger)]"
            >
              {weightError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="quick-body-weight">
                Body Weight ({weightUnit})
              </Label>
              <Input
                id="quick-body-weight"
                type="number"
                step="0.1"
                className="tabular-nums"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="quick-body-fat">Body Fat % (Optional)</Label>
              <Input
                id="quick-body-fat"
                type="number"
                step="0.1"
                placeholder="e.g., 15.5"
                className="tabular-nums"
                value={bodyFatInput}
                onChange={(e) => setBodyFatInput(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsWeightModalOpen(false)}
            >
              <span>Cancel</span>
            </Button>
            <Button type="submit" variant="primary">
              <span>Save Body Weight</span>
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
