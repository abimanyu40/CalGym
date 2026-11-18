"use client";

import React, { useEffect, useState } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Calculator, Loader2, Plus, Trash2 } from "lucide-react";
import {
  Button,
  Input,
  Label,
  ModalDialog,
  Select,
} from "@/components/ui/primitives";
import type { MealType } from "@/lib/store";
import {
  FoodLogInputSchema,
  type FoodLogFormValues,
  type FoodLogInput,
  SavedFoodInputSchema,
  type SavedFoodFormValues,
  type SavedFoodInput,
  AIReviewFormSchema,
  type AIReviewFormInput,
  type AIReviewFormValues,
  type DetectedFoodItem,
} from "@/lib/schemas";

export const MEAL_SLOTS: Array<{ key: MealType; title: string }> = [
  { key: "breakfast", title: "Breakfast" },
  { key: "lunch", title: "Lunch" },
  { key: "dinner", title: "Dinner" },
  { key: "snack", title: "Snacks" },
];

export interface QuotaInfo {
  limit: number;
  used: number;
  remaining: number;
  scanDate: string;
}

type LookupNutritionEstimate = {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source?: "ai" | "dictionary";
  aiFallback?: boolean;
};

type LookupNutritionResult =
  | {
      ok: true;
      estimate: LookupNutritionEstimate;
      quota?: QuotaInfo;
    }
  | { ok: false; message: string; quota?: QuotaInfo };

async function lookupFoodNutrition(
  rawName: string
): Promise<LookupNutritionResult> {
  try {
    const res = await fetch("/api/ai/estimate-food", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ foodName: rawName }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      estimate?: LookupNutritionEstimate;
      quota?: QuotaInfo;
      refundedQuota?: QuotaInfo;
      error?: string | { message?: string };
    };
    const nextQuota = data.quota ?? data.refundedQuota;
    if (res.ok && data.estimate) {
      return { ok: true, estimate: data.estimate, quota: nextQuota };
    }
    const apiErrorMessage =
      typeof data.error === "string"
        ? data.error
        : data.error?.message;
    return {
      ok: false,
      quota: nextQuota,
      message:
        apiErrorMessage ||
        (res.status === 429
          ? "Daily AI nutrition lookup limit reached. Enter nutrition values manually."
          : "Could not calculate nutrition right now. Enter values manually."),
    };
  } catch {
    return {
      ok: false,
      message:
        "Could not reach nutrition lookup while offline. Enter values manually.",
    };
  }
}

interface AiReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  heading: string;
  selectedDate: string;
  initialItems: DetectedFoodItem[];
  onConfirm: (values: AIReviewFormInput) => Promise<void>;
}

export function AiReviewModal({
  isOpen,
  onClose,
  heading,
  selectedDate,
  initialItems,
  onConfirm,
}: AiReviewModalProps) {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [submitError, setSubmitError] = useState<string | null>(null);
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setSubmitError(null);
    }
  }
  const aiReviewForm = useForm<AIReviewFormValues, unknown, AIReviewFormInput>({
    resolver: zodResolver(AIReviewFormSchema),
    defaultValues: {
      meal_type: "lunch",
      log_date: selectedDate,
      items: initialItems,
    },
  });

  const aiErrors = aiReviewForm.formState.errors;

  const {
    fields: aiItems,
    append: appendAiItem,
    remove: removeAiItem,
  } = useFieldArray({
    control: aiReviewForm.control,
    name: "items",
  });

  useEffect(() => {
    if (isOpen) {
      aiReviewForm.reset({
        meal_type: "lunch",
        log_date: selectedDate,
        items: initialItems,
      });
    }
  }, [isOpen, selectedDate, initialItems, aiReviewForm]);

  const handleConfirmSubmit = async (values: AIReviewFormInput) => {
    setSubmitError(null);
    try {
      await onConfirm(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to save reviewed meal items."
      );
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title={`Review AI Nutrition Estimate: ${heading}`}
      description="Inspect and edit detected food items, serving sizes, calories, and macros before saving to your logbook."
    >
      <form
        onSubmit={aiReviewForm.handleSubmit(handleConfirmSubmit)}
        className="space-y-4"
        noValidate
      >
        {submitError && (
          <p
            role="alert"
            className="text-xs font-semibold text-[var(--status-danger)]"
          >
            {submitError}
          </p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="ai-review-meal">Meal Slot</Label>
            <Select id="ai-review-meal" {...aiReviewForm.register("meal_type")}>
              {MEAL_SLOTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="ai-review-date">Log Date</Label>
            <Input
              id="ai-review-date"
              type="date"
              {...aiReviewForm.register("log_date")}
            />
            {aiErrors.log_date && (
              <p className="mt-1 text-xs text-[var(--status-danger)]">
                {aiErrors.log_date.message}
              </p>
            )}
          </div>
        </div>

        {aiErrors.items?.root?.message && (
          <p className="text-xs text-[var(--status-danger)]" role="alert">
            {aiErrors.items.root.message}
          </p>
        )}

        <div className="space-y-3">
          {aiItems.map((field, index) => {
            const itemError = aiErrors.items?.[index];
            return (
            <div
              key={field.id}
              className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-muted)] p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase text-[var(--text-secondary)]">
                  Detected Item #{index + 1}
                </span>
                {aiItems.length > 1 && (
                  <Button
                    type="button"
                    variant="danger-ghost"
                    size="sm"
                    onClick={() => removeAiItem(index)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <Label htmlFor={`ai-item-name-${index}`}>Food Name</Label>
                  <Input
                    id={`ai-item-name-${index}`}
                    {...aiReviewForm.register(`items.${index}.name`)}
                  />
                  {itemError?.name && (
                    <p className="mt-1 text-xs text-[var(--status-danger)]">
                      {itemError.name.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`ai-item-serving-${index}`}>
                    Serving Size
                  </Label>
                  <Input
                    id={`ai-item-serving-${index}`}
                    {...aiReviewForm.register(`items.${index}.serving_size`)}
                  />
                  {itemError?.serving_size && (
                    <p className="mt-1 text-xs text-[var(--status-danger)]">
                      {itemError.serving_size.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <Label htmlFor={`ai-item-kcal-${index}`}>kcal</Label>
                  <Input
                    id={`ai-item-kcal-${index}`}
                    type="number"
                    className="tabular-nums"
                    {...aiReviewForm.register(`items.${index}.calories_kcal`)}
                  />
                  {itemError?.calories_kcal && (
                    <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                      {itemError.calories_kcal.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`ai-item-p-${index}`}>Protein (g)</Label>
                  <Input
                    id={`ai-item-p-${index}`}
                    type="number"
                    step="0.1"
                    className="tabular-nums"
                    {...aiReviewForm.register(`items.${index}.protein_g`)}
                  />
                  {itemError?.protein_g && (
                    <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                      {itemError.protein_g.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`ai-item-c-${index}`}>Carbs (g)</Label>
                  <Input
                    id={`ai-item-c-${index}`}
                    type="number"
                    step="0.1"
                    className="tabular-nums"
                    {...aiReviewForm.register(`items.${index}.carbs_g`)}
                  />
                  {itemError?.carbs_g && (
                    <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                      {itemError.carbs_g.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`ai-item-f-${index}`}>Fat (g)</Label>
                  <Input
                    id={`ai-item-f-${index}`}
                    type="number"
                    step="0.1"
                    className="tabular-nums"
                    {...aiReviewForm.register(`items.${index}.fat_g`)}
                  />
                  {itemError?.fat_g && (
                    <p className="mt-1 text-[11px] text-[var(--status-danger)]">
                      {itemError.fat_g.message}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
          })}
        </div>

        <div className="space-y-2.5 pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full"
            onClick={() =>
              appendAiItem({
                name: "Additional Item",
                serving_size: "1 serving",
                calories_kcal: 100,
                protein_g: 5,
                carbs_g: 10,
                fat_g: 3,
              })
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Another Item</span>
          </Button>

          <div className="grid grid-cols-2 gap-2.5 w-full">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={aiReviewForm.formState.isSubmitting}
              onClick={onClose}
            >
              <span>Cancel</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={aiReviewForm.formState.isSubmitting}
            >
              <span>
                {aiReviewForm.formState.isSubmitting
                  ? "Saving..."
                  : "Confirm & Save to Logbook"}
              </span>
            </Button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}

interface ManualFoodModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  defaultMealType: MealType;
  onQuotaUpdate?: (quota: QuotaInfo) => void;
  onSubmitManual: (
    values: FoodLogInput,
    saveAlsoToLibrary: boolean
  ) => Promise<void>;
}

export function ManualFoodModal({
  isOpen,
  onClose,
  selectedDate,
  defaultMealType,
  onQuotaUpdate,
  onSubmitManual,
}: ManualFoodModalProps) {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [saveAlsoToLibrary, setSaveAlsoToLibrary] = useState(false);
  const [isCalculating, setIsCalculating] = useState(false);
  const [calcHint, setCalcHint] = useState<string | null>(null);
  const [calcTone, setCalcTone] = useState<"success" | "warning">("success");
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setSaveAlsoToLibrary(false);
      setCalcHint(null);
      setCalcTone("success");
      setSubmitError(null);
    }
  }

  const manualForm = useForm<FoodLogFormValues, unknown, FoodLogInput>({
    resolver: zodResolver(FoodLogInputSchema),
    defaultValues: {
      log_date: selectedDate,
      meal_type: defaultMealType,
      name: "",
      servings: 1,
      calories_kcal: 300,
      protein_g: 25,
      carbs_g: 30,
      fat_g: 8,
      source: "manual",
    },
  });

  useEffect(() => {
    if (isOpen) {
      manualForm.reset({
        log_date: selectedDate,
        meal_type: defaultMealType,
        name: "",
        servings: 1,
        calories_kcal: 300,
        protein_g: 25,
        carbs_g: 30,
        fat_g: 8,
        source: "manual",
      });
    }
  }, [isOpen, selectedDate, defaultMealType, manualForm]);

  const handleCalculateManualNutrition = async () => {
    const rawName = (manualForm.getValues("name") ?? "").trim();
    if (rawName.length < 2) {
      manualForm.setError("name", {
        type: "manual",
        message: "Enter a food name first to calculate nutrition.",
      });
      return;
    }

    manualForm.clearErrors("name");
    setIsCalculating(true);
    setCalcHint(null);

    try {
      const result = await lookupFoodNutrition(rawName);
      if (result.quota && onQuotaUpdate) {
        onQuotaUpdate(result.quota);
      }
      if (!result.ok) {
        setCalcTone("warning");
        setCalcHint(result.message);
        return;
      }
      const { estimate } = result;

      manualForm.setValue("calories_kcal", estimate.calories_kcal, {
        shouldValidate: true,
        shouldDirty: true,
      });
      manualForm.setValue("protein_g", estimate.protein_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      manualForm.setValue("carbs_g", estimate.carbs_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      manualForm.setValue("fat_g", estimate.fat_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      if (estimate.aiFallback) {
        setCalcTone("warning");
        setCalcHint(
          `AI unavailable — filled placeholder estimate for "${rawName}" (${estimate.calories_kcal} kcal). Review before saving.`
        );
      } else {
        setCalcTone("success");
        setCalcHint(
          `Calculated for "${rawName}": ${estimate.calories_kcal} kcal (${estimate.protein_g}g P, ${estimate.carbs_g}g C, ${estimate.fat_g}g F)`
        );
      }
    } finally {
      setIsCalculating(false);
    }
  };

  const handleSubmit = async (values: FoodLogInput) => {
    setSubmitError(null);
    try {
      await onSubmitManual(values, saveAlsoToLibrary);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to save food log."
      );
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Log Food Item Manually"
      description="Enter nutrition values per serving, or type a food name and click Calculate."
    >
      <form
        onSubmit={manualForm.handleSubmit(handleSubmit)}
        className="space-y-4"
        noValidate
      >
        {submitError && (
          <p
            role="alert"
            className="text-xs font-semibold text-[var(--status-danger)]"
          >
            {submitError}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="manual-meal-type">Meal Slot</Label>
            <Select
              id="manual-meal-type"
              {...manualForm.register("meal_type")}
            >
              {MEAL_SLOTS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="manual-servings">Servings</Label>
            <Input
              id="manual-servings"
              type="number"
              step="0.25"
              className="tabular-nums"
              {...manualForm.register("servings")}
            />
            {manualForm.formState.errors.servings && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {manualForm.formState.errors.servings.message}
              </p>
            )}
          </div>
        </div>

        <div>
          <Label htmlFor="manual-food-name">Food Name</Label>
          <div className="flex items-stretch gap-2">
            <div className="flex-1">
              <Input
                id="manual-food-name"
                placeholder="e.g., Greek Yogurt Bowl or 150g Chicken Breast"
                {...manualForm.register("name")}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={isCalculating}
              onClick={handleCalculateManualNutrition}
              className="shrink-0 whitespace-nowrap"
            >
              {isCalculating ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Calculating...</span>
                </>
              ) : (
                <>
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                  <span>Calculate</span>
                </>
              )}
            </Button>
          </div>
          {manualForm.formState.errors.name && (
            <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
              {manualForm.formState.errors.name.message}
            </p>
          )}
          {calcHint && !manualForm.formState.errors.name && (
            <p
              className={`mt-1 text-xs font-medium tabular-nums ${
                calcTone === "warning"
                  ? "text-[var(--status-danger)]"
                  : "text-[var(--status-success)]"
              }`}
            >
              {calcHint}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <Label htmlFor="manual-kcal">Calories (kcal)</Label>
            <Input
              id="manual-kcal"
              type="number"
              className="tabular-nums"
              {...manualForm.register("calories_kcal")}
            />
            {manualForm.formState.errors.calories_kcal && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {manualForm.formState.errors.calories_kcal.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="manual-protein">Protein (g)</Label>
            <Input
              id="manual-protein"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...manualForm.register("protein_g")}
            />
            {manualForm.formState.errors.protein_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {manualForm.formState.errors.protein_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="manual-carbs">Carbs (g)</Label>
            <Input
              id="manual-carbs"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...manualForm.register("carbs_g")}
            />
            {manualForm.formState.errors.carbs_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {manualForm.formState.errors.carbs_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="manual-fat">Fat (g)</Label>
            <Input
              id="manual-fat"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...manualForm.register("fat_g")}
            />
            {manualForm.formState.errors.fat_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {manualForm.formState.errors.fat_g.message}
              </p>
            )}
          </div>
        </div>

        <label
          htmlFor="save-also-checkbox"
          className="min-h-[44px] flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          <input
            id="save-also-checkbox"
            type="checkbox"
            checked={saveAlsoToLibrary}
            onChange={(e) => setSaveAlsoToLibrary(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
          <span>Also save this item to my Saved Foods Library</span>
        </label>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={manualForm.formState.isSubmitting}
            onClick={onClose}
          >
            <span>Cancel</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={manualForm.formState.isSubmitting}
          >
            <span>
              {manualForm.formState.isSubmitting
                ? "Saving..."
                : "Save Food Log"}
            </span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

interface SavedFoodModalProps {
  isOpen: boolean;
  onClose: () => void;
  onQuotaUpdate?: (quota: QuotaInfo) => void;
  onCreateSavedFood: (values: SavedFoodInput) => Promise<void>;
}

export function SavedFoodModal({
  isOpen,
  onClose,
  onQuotaUpdate,
  onCreateSavedFood,
}: SavedFoodModalProps) {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [isCalculatingSaved, setIsCalculatingSaved] = useState(false);
  const [calcHint, setCalcHint] = useState<string | null>(null);
  const [calcTone, setCalcTone] = useState<"success" | "warning">("success");
  const [submitError, setSubmitError] = useState<string | null>(null);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setCalcHint(null);
      setCalcTone("success");
      setSubmitError(null);
    }
  }

  const savedFoodForm = useForm<SavedFoodFormValues, unknown, SavedFoodInput>({
    resolver: zodResolver(SavedFoodInputSchema),
    defaultValues: {
      name: "",
      serving_label: "100g",
      calories_kcal: 200,
      protein_g: 20,
      carbs_g: 15,
      fat_g: 5,
    },
  });

  useEffect(() => {
    if (isOpen) {
      savedFoodForm.reset({
        name: "",
        serving_label: "100g",
        calories_kcal: 200,
        protein_g: 20,
        carbs_g: 15,
        fat_g: 5,
      });
    }
  }, [isOpen, savedFoodForm]);

  const handleCalculateSavedFood = async () => {
    const rawName = (savedFoodForm.getValues("name") ?? "").trim();
    if (rawName.length < 2) {
      savedFoodForm.setError("name", {
        type: "manual",
        message: "Enter a food name first to calculate nutrition.",
      });
      return;
    }

    savedFoodForm.clearErrors("name");
    setCalcHint(null);
    setIsCalculatingSaved(true);
    try {
      const result = await lookupFoodNutrition(rawName);
      if (result.quota && onQuotaUpdate) {
        onQuotaUpdate(result.quota);
      }
      if (!result.ok) {
        setCalcTone("warning");
        setCalcHint(result.message);
        return;
      }
      const { estimate } = result;

      savedFoodForm.setValue("calories_kcal", estimate.calories_kcal, {
        shouldValidate: true,
        shouldDirty: true,
      });
      savedFoodForm.setValue("protein_g", estimate.protein_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      savedFoodForm.setValue("carbs_g", estimate.carbs_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      savedFoodForm.setValue("fat_g", estimate.fat_g, {
        shouldValidate: true,
        shouldDirty: true,
      });
      if (estimate.aiFallback) {
        setCalcTone("warning");
        setCalcHint(
          `AI unavailable — filled placeholder estimate for "${rawName}" (${estimate.calories_kcal} kcal). Review before saving.`
        );
      } else {
        setCalcTone("success");
        setCalcHint(
          `Calculated for "${rawName}": ${estimate.calories_kcal} kcal (${estimate.protein_g}g P, ${estimate.carbs_g}g C, ${estimate.fat_g}g F)`
        );
      }
    } finally {
      setIsCalculatingSaved(false);
    }
  };

  const handleSubmitSaved = async (values: SavedFoodInput) => {
    setSubmitError(null);
    try {
      await onCreateSavedFood(values);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to save food to library."
      );
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Add Custom Saved Food"
      description="Save a frequently eaten food or meal for one-tap logging."
    >
      <form
        onSubmit={savedFoodForm.handleSubmit(handleSubmitSaved)}
        className="space-y-4"
        noValidate
      >
        {submitError && (
          <p
            role="alert"
            className="text-xs font-semibold text-[var(--status-danger)]"
          >
            {submitError}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Label htmlFor="sf-name">Food Name</Label>
            <div className="flex items-stretch gap-2">
              <div className="flex-1">
                <Input
                  id="sf-name"
                  placeholder="e.g., Whey Protein Shake"
                  {...savedFoodForm.register("name")}
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={isCalculatingSaved}
                onClick={handleCalculateSavedFood}
                className="shrink-0 whitespace-nowrap"
              >
                {isCalculatingSaved ? (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Calculate</span>
              </Button>
            </div>
            {savedFoodForm.formState.errors.name && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.name.message}
              </p>
            )}
            {calcHint && !savedFoodForm.formState.errors.name && (
              <p
                className={`mt-1 text-xs font-medium tabular-nums ${
                  calcTone === "warning"
                    ? "text-[var(--status-danger)]"
                    : "text-[var(--status-success)]"
                }`}
              >
                {calcHint}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="sf-serving">Serving Label</Label>
            <Input
              id="sf-serving"
              placeholder="e.g., 1 scoop (32g)"
              {...savedFoodForm.register("serving_label")}
            />
            {savedFoodForm.formState.errors.serving_label && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.serving_label.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <Label htmlFor="sf-kcal">kcal</Label>
            <Input
              id="sf-kcal"
              type="number"
              className="tabular-nums"
              {...savedFoodForm.register("calories_kcal")}
            />
            {savedFoodForm.formState.errors.calories_kcal && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.calories_kcal.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="sf-p">Protein (g)</Label>
            <Input
              id="sf-p"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...savedFoodForm.register("protein_g")}
            />
            {savedFoodForm.formState.errors.protein_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.protein_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="sf-c">Carbs (g)</Label>
            <Input
              id="sf-c"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...savedFoodForm.register("carbs_g")}
            />
            {savedFoodForm.formState.errors.carbs_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.carbs_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="sf-f">Fat (g)</Label>
            <Input
              id="sf-f"
              type="number"
              step="0.1"
              className="tabular-nums"
              {...savedFoodForm.register("fat_g")}
            />
            {savedFoodForm.formState.errors.fat_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {savedFoodForm.formState.errors.fat_g.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={savedFoodForm.formState.isSubmitting}
            onClick={onClose}
          >
            <span>Cancel</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={savedFoodForm.formState.isSubmitting}
          >
            <span>
              {savedFoodForm.formState.isSubmitting
                ? "Saving..."
                : "Save to Library"}
            </span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
