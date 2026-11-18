"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Compass } from "lucide-react";
import {
  Button,
  Card,
  FeedbackBanner,
  Input,
  Label,
  Select,
} from "@/components/ui/primitives";
import {
  OnboardingSchema,
  type OnboardingFormValues,
  type OnboardingInput,
} from "@/lib/schemas";
import { useCalGym } from "@/lib/store";
import {
  formatTimezoneWithUtcOffset,
  getSafeTimeZone,
  getTimezoneOptions,
} from "@/lib/dates";

export default function OnboardingPage() {
  const router = useRouter();
  const { profile, updateProfile } = useCalGym();

  const detectedTz = getSafeTimeZone();
  const timezoneOptions = getTimezoneOptions(profile.timezone);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingFormValues, unknown, OnboardingInput>({
    resolver: zodResolver(OnboardingSchema),
    defaultValues: {
      weight_unit: profile.weight_unit ?? "kg",
      timezone: profile.timezone || detectedTz,
      calorie_target_kcal: profile.calorie_target_kcal ?? 2200,
      protein_target_g: profile.protein_target_g ?? 165,
      carbs_target_g: profile.carbs_target_g ?? 220,
      fat_target_g: profile.fat_target_g ?? 70,
      default_rest_sec: profile.default_rest_sec ?? 90,
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const selectedUnit = useWatch({ control, name: "weight_unit" });

  const onSubmit = async (values: OnboardingInput) => {
    setSubmitError(null);
    const result = await updateProfile({
      ...values,
      onboarding_completed: true,
    });
    if (!result.ok) {
      setSubmitError(
        result.error ?? "Could not save your targets. Please try again."
      );
      return;
    }
    router.push("/");
  };

  return (
    <Card className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Configure your daily targets
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Your daily calorie target stays fixed. Gym and cardio workouts are tracked alongside nutrition without inflating your food budget.
        </p>
      </div>

      {submitError && (
        <FeedbackBanner
          tone="error"
          text={submitError}
          onDismiss={() => setSubmitError(null)}
        />
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
            Preferred Unit System
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <label
              htmlFor="unit-kg"
              className={`min-h-[48px] flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-sm font-semibold ${
                selectedUnit === "kg"
                  ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              }`}
            >
              <span>Metric (kg / km)</span>
              <input
                id="unit-kg"
                type="radio"
                value="kg"
                {...register("weight_unit")}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
            </label>

            <label
              htmlFor="unit-lbs"
              className={`min-h-[48px] flex items-center justify-between rounded-2xl border px-3.5 py-2.5 text-sm font-semibold ${
                selectedUnit === "lbs"
                  ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              }`}
            >
              <span>Imperial (lbs / mi)</span>
              <input
                id="unit-lbs"
                type="radio"
                value="lbs"
                {...register("weight_unit")}
                className="h-4 w-4 accent-[var(--accent-primary)]"
              />
            </label>
          </div>
        </fieldset>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <Label htmlFor="onboarding-timezone" className="mb-0">
              Local Timezone (IANA)
            </Label>
            <button
              type="button"
              onClick={() => setValue("timezone", detectedTz)}
              className="ui-btn rounded-full bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)] border border-[var(--accent-primary)]/40 px-2.5 py-1 text-xs font-bold inline-flex items-center gap-1 hover:border-[var(--accent-primary)]"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Use Detected ({detectedTz})</span>
            </button>
          </div>
          <Select id="onboarding-timezone" {...register("timezone")}>
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {formatTimezoneWithUtcOffset(tz)}
              </option>
            ))}
          </Select>
          {errors.timezone && (
            <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
              {errors.timezone.message}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="onboarding-kcal">Fixed Daily Calorie Target (kcal)</Label>
            <Input
              id="onboarding-kcal"
              type="number"
              className="tabular-nums"
              {...register("calorie_target_kcal")}
            />
            {errors.calorie_target_kcal && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {errors.calorie_target_kcal.message}
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="onboarding-rest">Default Rest Timer (seconds)</Label>
            <Input
              id="onboarding-rest"
              type="number"
              className="tabular-nums"
              {...register("default_rest_sec")}
            />
            {errors.default_rest_sec && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {errors.default_rest_sec.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label htmlFor="onboarding-protein">Protein (g)</Label>
            <Input
              id="onboarding-protein"
              type="number"
              className="tabular-nums"
              {...register("protein_target_g")}
            />
            {errors.protein_target_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {errors.protein_target_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="onboarding-carbs">Carbs (g)</Label>
            <Input
              id="onboarding-carbs"
              type="number"
              className="tabular-nums"
              {...register("carbs_target_g")}
            />
            {errors.carbs_target_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {errors.carbs_target_g.message}
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="onboarding-fat">Fat (g)</Label>
            <Input
              id="onboarding-fat"
              type="number"
              className="tabular-nums"
              {...register("fat_target_g")}
            />
            {errors.fat_target_g && (
              <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                {errors.fat_target_g.message}
              </p>
            )}
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={isSubmitting}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Save Targets & Open Today Dashboard</span>
        </Button>
      </form>
    </Card>
  );
}
