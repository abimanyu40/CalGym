"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  Plus,
  Copy,
  Trash2,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Utensils,
} from "lucide-react";
import {
  Button,
  Card,
  ConfirmDialog,
  FeedbackBanner,
  Label,
  MacroProgressRow,
  Select,
  StatusTag,
} from "@/components/ui/primitives";
import { useCalGym, type MealType } from "@/lib/store";
import {
  formatReadableLocalDate,
  shiftLocalDate,
} from "@/lib/dates";
import type {
  FoodLogInput,
  SavedFoodInput,
  AIReviewFormInput,
  DetectedFoodItem,
} from "@/lib/schemas";
import { compressMealImageToDataUrl } from "@/lib/image-compress";
import {
  AiReviewModal,
  ManualFoodModal,
  MEAL_SLOTS,
  SavedFoodModal,
  type QuotaInfo,
} from "@/components/calories/calorie-modals";

export default function CaloriesPage() {
  const {
    isDemoMode,
    profile,
    todayDateStr,
    foodLogs,
    savedFoods,
    addFoodLog,
    addFoodLogsBatch,
    deleteFoodLog,
    copyFoodLogsFromDate,
    addSavedFood,
    deleteSavedFood,
    loadHistoryRange,
  } = useCalGym();

  const [prevTodayDateStr, setPrevTodayDateStr] = useState(todayDateStr);
  const [selectedDate, setSelectedDate] = useState(todayDateStr);
  if (todayDateStr !== prevTodayDateStr) {
    setPrevTodayDateStr(todayDateStr);
    if (selectedDate === prevTodayDateStr) {
      setSelectedDate(todayDateStr);
    }
  }
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [quotaError, setQuotaError] = useState<string | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [isCopyingYesterday, setIsCopyingYesterday] = useState(false);
  const [loggingSavedId, setLoggingSavedId] = useState<string | null>(null);
  const [isDeletingFood, setIsDeletingFood] = useState(false);
  const [isDeletingSaved, setIsDeletingSaved] = useState(false);
  const [scanBanner, setScanBanner] = useState<{
    tone: "error" | "success" | "info";
    text: string;
  } | null>(null);

  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualDefaultMeal, setManualDefaultMeal] = useState<MealType>("lunch");
  const [isSavedFoodModalOpen, setIsSavedFoodModalOpen] = useState(false);
  const [isAiReviewOpen, setIsAiReviewOpen] = useState(false);
  const [aiReviewHeading, setAiReviewHeading] = useState("Detected Meal");
  const [aiInitialItems, setAiInitialItems] = useState<DetectedFoodItem[]>([]);
  const [quickLogMealType, setQuickLogMealType] = useState<MealType>("lunch");
  const [pendingDeleteFoodLogId, setPendingDeleteFoodLogId] = useState<
    string | null
  >(null);
  const [pendingDeleteSavedFoodId, setPendingDeleteSavedFoodId] = useState<
    string | null
  >(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadHistoryRange(
      shiftLocalDate(selectedDate, -1),
      selectedDate,
      "calories"
    );
  }, [selectedDate, loadHistoryRange]);

  useEffect(() => {
    let active = true;
    const quotaUrl = isDemoMode
      ? `/api/ai/quota?timezone=${encodeURIComponent(profile.timezone)}`
      : "/api/ai/quota";
    fetch(quotaUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("Could not load daily AI scan quota.");
        }
        return (await res.json()) as QuotaInfo;
      })
      .then((data) => {
        if (!active) return;
        setQuota(data);
        setQuotaError(null);
      })
      .catch((err) => {
        if (!active) return;
        setQuotaError(
          err instanceof Error ? err.message : "Failed to load scan quota."
        );
      })
      .finally(() => {
        if (active) setQuotaLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isDemoMode, profile.timezone]);

  const dayLogs = foodLogs.filter((f) => f.log_date === selectedDate);
  const totalCalories = dayLogs.reduce((acc, f) => acc + f.calories_kcal, 0);
  const totalProtein = dayLogs.reduce((acc, f) => acc + f.protein_g, 0);
  const totalCarbs = dayLogs.reduce((acc, f) => acc + f.carbs_g, 0);
  const totalFat = dayLogs.reduce((acc, f) => acc + f.fat_g, 0);

  const remainingCalories = profile.calorie_target_kcal - totalCalories;
  const yesterdayStr = shiftLocalDate(selectedDate, -1);
  const yesterdayCount = foodLogs.filter(
    (f) => f.log_date === yesterdayStr
  ).length;

  const openManualModal = (defaultMeal: MealType = "lunch") => {
    setManualDefaultMeal(defaultMeal);
    setIsManualModalOpen(true);
  };

  const handleManualSubmit = async (
    values: FoodLogInput,
    saveAlsoToLibrary: boolean
  ) => {
    await addFoodLog({
      log_date: selectedDate,
      meal_type: values.meal_type,
      name: values.name,
      servings: values.servings,
      calories_kcal: Math.round(values.calories_kcal * values.servings),
      protein_g: Math.round(values.protein_g * values.servings * 10) / 10,
      carbs_g: Math.round(values.carbs_g * values.servings * 10) / 10,
      fat_g: Math.round(values.fat_g * values.servings * 10) / 10,
      source: "manual",
    });

    if (saveAlsoToLibrary) {
      try {
        await addSavedFood({
          name: values.name,
          serving_label: "1 serving",
          calories_kcal: values.calories_kcal,
          protein_g: values.protein_g,
          carbs_g: values.carbs_g,
          fat_g: values.fat_g,
        });
      } catch (err) {
        setIsManualModalOpen(false);
        setScanBanner({
          tone: "error",
          text: `Logged "${values.name}" to ${values.meal_type}, but failed to save it to Saved Foods Library: ${
            err instanceof Error ? err.message : "Database sync error."
          }`,
        });
        return;
      }
    }

    setIsManualModalOpen(false);
    setScanBanner({
      tone: "success",
      text: saveAlsoToLibrary
        ? `Added "${values.name}" to ${values.meal_type} and saved it to your library.`
        : `Added "${values.name}" to ${values.meal_type}.`,
    });
  };

  const handleSavedFoodCreate = async (values: SavedFoodInput) => {
    await addSavedFood(values);
    setIsSavedFoodModalOpen(false);
    setScanBanner({
      tone: "success",
      text: `Saved "${values.name}" to your reusable food library.`,
    });
  };

  const handleCopyYesterday = async () => {
    if (isCopyingYesterday) return;
    setIsCopyingYesterday(true);
    try {
      const count = await copyFoodLogsFromDate(yesterdayStr, selectedDate);
      if (count === 0) {
        setScanBanner({
          tone: "info",
          text: `No meals found on ${yesterdayStr} to copy.`,
        });
      } else {
        setScanBanner({
          tone: "success",
          text: `Copied ${count} meal item(s) from ${yesterdayStr} to ${selectedDate}.`,
        });
      }
    } catch (err) {
      setScanBanner({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not copy yesterday's meals.",
      });
    } finally {
      setIsCopyingYesterday(false);
    }
  };

  const handlePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsScanning(true);
    setScanBanner(null);

    try {
      const base64DataUrl = await compressMealImageToDataUrl(file);
      const res = await fetch("/api/ai/analyze-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isDemoMode
            ? { imageBase64: base64DataUrl, timezone: profile.timezone }
            : { imageBase64: base64DataUrl }
        ),
      });

      const payload = await res.json();
      if (payload.quota) {
        setQuota(payload.quota);
      }

      if (!res.ok) {
        throw new Error(
          payload?.error?.message ?? "AI meal analysis failed. Quota refunded."
        );
      }

      setAiReviewHeading(payload.estimate.meal_name || "AI Analyzed Meal");
      setAiInitialItems(payload.estimate.items ?? []);
      setIsAiReviewOpen(true);
    } catch (err) {
      setScanBanner({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not analyze photo. Quota was not deducted.",
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleConfirmAiReview = async (values: AIReviewFormInput) => {
    await addFoodLogsBatch(
      values.items.map((item) => ({
        log_date: values.log_date,
        meal_type: values.meal_type,
        name: `${item.name} (${item.serving_size})`,
        servings: 1,
        calories_kcal: Math.round(item.calories_kcal),
        protein_g: Math.round(item.protein_g * 10) / 10,
        carbs_g: Math.round(item.carbs_g * 10) / 10,
        fat_g: Math.round(item.fat_g * 10) / 10,
        source: "ai_photo" as const,
      }))
    );

    setIsAiReviewOpen(false);
    setScanBanner({
      tone: "success",
      text: `Confirmed and logged ${values.items.length} reviewed item(s) to ${values.meal_type}.`,
    });
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Page Title & Date Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Calories
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
            Daily target: {profile.calorie_target_kcal} kcal ({profile.timezone})
          </p>
        </div>

        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
          <div className="flex-1 sm:flex-initial inline-flex items-center justify-between rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedDate(shiftLocalDate(selectedDate, -1))}
              aria-label="Previous day"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prev</span>
            </Button>
            <div className="min-w-[132px] px-2 text-center text-xs font-bold tabular-nums leading-tight">
              <div className="text-[var(--text-primary)]">
                {formatReadableLocalDate(selectedDate)}
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                {selectedDate === todayDateStr ? "Today" : selectedDate}
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedDate(shiftLocalDate(selectedDate, 1))}
              aria-label="Next day"
            >
              <span>Next</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {selectedDate !== todayDateStr && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelectedDate(todayDateStr)}
            >
              <span>Today</span>
            </Button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {scanBanner && (
        <FeedbackBanner
          tone={scanBanner.tone}
          text={scanBanner.text}
          onDismiss={() => setScanBanner(null)}
        />
      )}

      {/* Primary Focal Point: Daily Calorie Budget & Macro Progress */}
      <Card className="space-y-4 border-[var(--border-strong)]">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Daily Intake vs Fixed Budget
            </p>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="text-3xl font-black text-[var(--text-primary)]">
                {totalCalories}
              </span>
              <span className="text-sm font-semibold text-[var(--text-secondary)]">
                / {profile.calorie_target_kcal} kcal
              </span>
            </div>
          </div>

          <div className="text-right tabular-nums">
            {remainingCalories >= 0 ? (
              <StatusTag tone="success">
                {remainingCalories} kcal remaining
              </StatusTag>
            ) : (
              <StatusTag tone="danger">
                {Math.abs(remainingCalories)} kcal over target
              </StatusTag>
            )}
          </div>
        </div>

        <div className="h-3 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden border border-[var(--border-default)]">
          <div
            className="progress-fill h-full rounded-full bg-[var(--accent-primary)]"
            style={{
              width: `${Math.min(
                100,
                Math.round((totalCalories / profile.calorie_target_kcal) * 100)
              )}%`,
            }}
          />
        </div>

        <MacroProgressRow
          macros={[
            {
              label: "Protein",
              current: totalProtein,
              target: profile.protein_target_g,
            },
            {
              label: "Carbs",
              current: totalCarbs,
              target: profile.carbs_target_g,
            },
            {
              label: "Fat",
              current: totalFat,
              target: profile.fat_target_g,
            },
          ]}
        />
      </Card>

      {/* Unified Quick Logging Toolbar */}
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Add Food
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Scan a meal photo to review AI macro estimates, enter macros manually, or copy yesterday.
            </p>
          </div>

          {quotaLoading ? (
            <StatusTag tone="neutral">Loading quota...</StatusTag>
          ) : quotaError ? (
            <StatusTag tone="warning">{quotaError}</StatusTag>
          ) : quota ? (
            <StatusTag tone={quota.remaining > 2 ? "accent" : "warning"}>
              {quota.remaining}/{quota.limit} scans left today
            </StatusTag>
          ) : null}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={handlePhotoSelected}
          className="sr-only"
          id="meal-photo-input"
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <Button
            variant="primary"
            className="w-full"
            onClick={() => fileInputRef.current?.click()}
            disabled={isScanning || (quota !== null && quota.remaining <= 0)}
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            <span>
              {isScanning
                ? "Analyzing Photo..."
                : "Snap Meal Photo (AI)"}
            </span>
          </Button>

          <Button
            variant="secondary"
            className="w-full"
            onClick={() => openManualModal("lunch")}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Manually</span>
          </Button>

          <Button
            variant="outline"
            className="w-full"
            onClick={handleCopyYesterday}
            disabled={yesterdayCount === 0 || isCopyingYesterday}
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
            <span>
              {isCopyingYesterday
                ? "Copying..."
                : `Copy Yesterday (${yesterdayCount})`}
            </span>
          </Button>
        </div>
      </Card>

      {/* Meal Slots Breakdown */}
      <section aria-label="Daily meal slots" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Meals for {selectedDate}
          </h2>
          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
            {dayLogs.length} item{dayLogs.length === 1 ? "" : "s"} logged
          </span>
        </div>

        {dayLogs.length === 0 && (
          <Card className="border-dashed text-center py-8 space-y-3">
            <Utensils
              className="h-8 w-8 mx-auto text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                No food logged for {selectedDate} yet
              </h3>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto mt-1">
                Start your daily nutrition log by snapping a meal photo above, entering a food item manually, or picking from your saved foods below.
              </p>
            </div>
            <div className="flex justify-center gap-2 pt-1">
              <Button
                variant="primary"
                size="sm"
                onClick={() => openManualModal("breakfast")}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Log Breakfast Item</span>
              </Button>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MEAL_SLOTS.map((slot) => {
            const items = dayLogs.filter((f) => f.meal_type === slot.key);
            const slotKcal = items.reduce((s, i) => s + i.calories_kcal, 0);

            return (
              <Card key={slot.key} className="space-y-3 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {slot.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {slotKcal} kcal total
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={`Add item to ${slot.title}`}
                      onClick={() => openManualModal(slot.key)}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add</span>
                    </Button>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)] py-2">
                      No items in {slot.title.toLowerCase()} yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--border-default)]">
                      {items.map((item) => (
                        <li
                          key={item.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                                {item.name}
                              </span>
                              <StatusTag
                                className="hidden sm:inline-flex"
                                tone={
                                  item.source === "ai_photo"
                                    ? "accent"
                                    : "neutral"
                                }
                              >
                                {item.source === "ai_photo"
                                  ? "AI Reviewed"
                                  : item.source === "saved"
                                    ? "Saved"
                                    : "Manual"}
                              </StatusTag>
                            </div>
                            <p className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                              {item.calories_kcal} kcal | P: {item.protein_g}g | C:{" "}
                              {item.carbs_g}g | F: {item.fat_g}g
                            </p>
                          </div>

                          <Button
                            variant="danger-ghost"
                            size="icon"
                            onClick={() => setPendingDeleteFoodLogId(item.id)}
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Saved Foods Library */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Saved Foods Library
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Store go-to meals and staples for 1-tap logging.
            </p>
          </div>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex items-center gap-2 flex-1 sm:flex-initial">
              <Label
                htmlFor="quick-log-slot"
                className="mb-0 text-xs whitespace-nowrap shrink-0"
              >
                Log into:
              </Label>
              <Select
                id="quick-log-slot"
                value={quickLogMealType}
                onChange={(e) => setQuickLogMealType(e.target.value as MealType)}
                className="flex-1 sm:w-44 sm:flex-none"
              >
                {MEAL_SLOTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.title}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="w-full sm:w-auto whitespace-nowrap shrink-0"
              onClick={() => setIsSavedFoodModalOpen(true)}
            >
              <BookmarkPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>New Saved Food</span>
            </Button>
          </div>
        </div>

        {savedFoods.length === 0 ? (
          <div className="py-4 text-xs text-[var(--text-secondary)]">
            No saved foods yet. Add a staple above or check &ldquo;Also save to my Saved Foods Library&rdquo; when logging a meal.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-default)]">
            {savedFoods.map((sf) => (
              <li
                key={sf.id}
                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {sf.name}{" "}
                    <span className="text-xs font-normal text-[var(--text-secondary)]">
                      ({sf.serving_label})
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums mt-0.5">
                    {sf.calories_kcal} kcal | P: {sf.protein_g}g | C: {sf.carbs_g}g | F:{" "}
                    {sf.fat_g}g
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={loggingSavedId === sf.id}
                    onClick={async () => {
                      if (loggingSavedId === sf.id) return;
                      setLoggingSavedId(sf.id);
                      try {
                        await addFoodLog({
                          log_date: selectedDate,
                          meal_type: quickLogMealType,
                          name: `${sf.name} (${sf.serving_label})`,
                          servings: 1,
                          calories_kcal: sf.calories_kcal,
                          protein_g: sf.protein_g,
                          carbs_g: sf.carbs_g,
                          fat_g: sf.fat_g,
                          source: "saved",
                        });
                        setScanBanner({
                          tone: "success",
                          text: `Added "${sf.name}" to ${quickLogMealType}.`,
                        });
                      } catch (err) {
                        setScanBanner({
                          tone: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Could not log saved food.",
                        });
                      } finally {
                        setLoggingSavedId((prev) =>
                          prev === sf.id ? null : prev
                        );
                      }
                    }}
                  >
                    <span>{loggingSavedId === sf.id ? "Adding..." : "+ Log"}</span>
                  </Button>
                  <Button
                    variant="danger-ghost"
                    size="icon"
                    onClick={() => setPendingDeleteSavedFoodId(sf.id)}
                    aria-label={`Delete saved food ${sf.name}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <AiReviewModal
        isOpen={isAiReviewOpen}
        onClose={() => setIsAiReviewOpen(false)}
        heading={aiReviewHeading}
        selectedDate={selectedDate}
        initialItems={aiInitialItems}
        onConfirm={handleConfirmAiReview}
      />

      <ManualFoodModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        selectedDate={selectedDate}
        defaultMealType={manualDefaultMeal}
        onQuotaUpdate={setQuota}
        onSubmitManual={handleManualSubmit}
      />

      <SavedFoodModal
        isOpen={isSavedFoodModalOpen}
        onClose={() => setIsSavedFoodModalOpen(false)}
        onQuotaUpdate={setQuota}
        onCreateSavedFood={handleSavedFoodCreate}
      />

      {(() => {
        const targetLog = pendingDeleteFoodLogId
          ? foodLogs.find((f) => f.id === pendingDeleteFoodLogId) ?? null
          : null;
        return (
          <ConfirmDialog
            isOpen={Boolean(pendingDeleteFoodLogId)}
            onClose={() => setPendingDeleteFoodLogId(null)}
            isBusy={isDeletingFood}
            onConfirm={async () => {
              if (!pendingDeleteFoodLogId || isDeletingFood) return;
              const idToDelete = pendingDeleteFoodLogId;
              setIsDeletingFood(true);
              try {
                await deleteFoodLog(idToDelete);
                setPendingDeleteFoodLogId(null);
              } catch (err) {
                setPendingDeleteFoodLogId(null);
                setScanBanner({
                  tone: "error",
                  text:
                    err instanceof Error
                      ? err.message
                      : "Could not delete food log.",
                });
              } finally {
                setIsDeletingFood(false);
              }
            }}
            title="Delete Food Log?"
            message={
              targetLog
                ? `Remove "${targetLog.name}" (${targetLog.calories_kcal} kcal) from your ${targetLog.meal_type} log?`
                : "Remove this logged food item?"
            }
            confirmLabel="Delete Log"
            cancelLabel="Keep Log"
            tone="danger"
          />
        );
      })()}
      {(() => {
        const targetSaved = pendingDeleteSavedFoodId
          ? savedFoods.find((sf) => sf.id === pendingDeleteSavedFoodId) ?? null
          : null;
        return (
          <ConfirmDialog
            isOpen={Boolean(pendingDeleteSavedFoodId)}
            onClose={() => setPendingDeleteSavedFoodId(null)}
            isBusy={isDeletingSaved}
            onConfirm={async () => {
              if (!pendingDeleteSavedFoodId || isDeletingSaved) return;
              const idToDelete = pendingDeleteSavedFoodId;
              setIsDeletingSaved(true);
              try {
                await deleteSavedFood(idToDelete);
                setPendingDeleteSavedFoodId(null);
              } catch (err) {
                setPendingDeleteSavedFoodId(null);
                setScanBanner({
                  tone: "error",
                  text:
                    err instanceof Error
                      ? err.message
                      : "Could not delete saved food.",
                });
              } finally {
                setIsDeletingSaved(false);
              }
            }}
            title="Delete Saved Food?"
            message={
              targetSaved
                ? `Remove "${targetSaved.name}" (${targetSaved.calories_kcal} kcal) from your saved foods library?`
                : "Remove this saved food item?"
            }
            confirmLabel="Delete Saved Food"
            cancelLabel="Keep Food"
            tone="danger"
          />
        );
      })()}
    </div>
  );
}
