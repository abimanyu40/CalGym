"use client";

import React, { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Check,
  CheckCircle2,
  LogOut,
  Smartphone,
  Sun,
  Moon,
  Monitor,
} from "lucide-react";
import {
  Button,
  Card,
  Input,
  Label,
  Select,
  StatusTag,
} from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import { SettingsSchema, type SettingsInput } from "@/lib/schemas";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  lbsToKg,
  miToKm,
} from "@/lib/units";
import {
  formatTimezoneWithUtcOffset,
  getSafeTimeZone,
  getTimezoneOptions,
} from "@/lib/dates";

export default function SettingsPage() {
  const { profile, isReady, updateProfile, signOutUser, isDemoMode } =
    useCalGym();
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  const tzOptions = getTimezoneOptions(profile.timezone);
  const detectedTimezone = getSafeTimeZone();

  const form = useForm<SettingsInput>({
    resolver: zodResolver(SettingsSchema),
    defaultValues: {
      weight_unit: profile.weight_unit,
      timezone: profile.timezone,
      calorie_target_kcal: profile.calorie_target_kcal,
      protein_target_g: profile.protein_target_g,
      carbs_target_g: profile.carbs_target_g,
      fat_target_g: profile.fat_target_g,
      default_rest_sec: profile.default_rest_sec,
      theme: profile.theme,
    },
  });

  useEffect(() => {
    if (!isReady || form.formState.isDirty) return;
    form.reset({
      weight_unit: profile.weight_unit,
      timezone: profile.timezone,
      calorie_target_kcal: profile.calorie_target_kcal,
      protein_target_g: profile.protein_target_g,
      carbs_target_g: profile.carbs_target_g,
      fat_target_g: profile.fat_target_g,
      default_rest_sec: profile.default_rest_sec,
      theme: profile.theme,
    });
  }, [isReady, profile, form]);

  const watchedUnit = form.watch("weight_unit");
  const watchedTheme = form.watch("theme");

  const sample100LbsInKg = formatDisplayNumber(
    formatWeightValue(lbsToKg(100), "kg")
  );
  const sample5MiInKm = formatDisplayNumber(
    formatDistanceValue(miToKm(5), "km")
  );

  const onSubmit = async (values: SettingsInput) => {
    await updateProfile({
      ...values,
      onboarding_completed: true,
    });
    form.reset(values);
    setSavedBanner(
      `Saved preferences: ${values.weight_unit.toUpperCase()} units, ${values.calorie_target_kcal} kcal fixed daily budget, ${values.theme} theme.`
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
          Manage units (kg/km vs lbs/mi), daily nutrition targets, rest timer, and theme.
        </p>
      </div>

      {savedBanner && (
        <div
          role="status"
          className="ui-popup-enter rounded-2xl border border-[var(--status-success)] bg-[var(--status-success-bg)] p-3 text-xs sm:text-sm font-medium text-[var(--status-success)] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setSavedBanner(null)}
            className="ui-btn rounded-full px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-surface)]/40 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
        noValidate
      >
        {/* Unit System & Theme Card */}
        <Card className="space-y-5">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Units & Display Theme
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)] mt-0.5 tabular-nums">
              Canonical storage in full-precision kg/km with 1-decimal display conversion (e.g., 100 lbs = {sample100LbsInKg} kg, 5 mi = {sample5MiInKm} km).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[var(--text-primary)]">
                Weight & Cardio Distance Units
              </legend>
              <div className="grid grid-cols-2 gap-2.5">
                <label
                  htmlFor="settings-unit-kg"
                  className={`cursor-pointer min-h-[48px] flex items-center justify-between rounded-2xl border px-3.5 py-2 text-xs font-bold transition-colors duration-150 ${
                    watchedUnit === "kg"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)]"
                      : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                  }`}
                >
                  <span>Metric (kg / km)</span>
                  <input
                    id="settings-unit-kg"
                    type="radio"
                    value="kg"
                    {...form.register("weight_unit")}
                    onChange={() => {
                      form.setValue("weight_unit", "kg");
                      updateProfile({ weight_unit: "kg" });
                    }}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>

                <label
                  htmlFor="settings-unit-lbs"
                  className={`cursor-pointer min-h-[48px] flex items-center justify-between rounded-2xl border px-3.5 py-2 text-xs font-bold transition-colors duration-150 ${
                    watchedUnit === "lbs"
                      ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)]"
                      : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                  }`}
                >
                  <span>Imperial (lbs / mi)</span>
                  <input
                    id="settings-unit-lbs"
                    type="radio"
                    value="lbs"
                    {...form.register("weight_unit")}
                    onChange={() => {
                      form.setValue("weight_unit", "lbs");
                      updateProfile({ weight_unit: "lbs" });
                    }}
                    className="h-4 w-4 accent-[var(--accent-primary)]"
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="text-xs font-semibold text-[var(--text-primary)]">
                Color Theme
                <span className="hidden sm:inline"> (WCAG AA Verified)</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "light", label: "Light", icon: Sun },
                    { value: "dark", label: "Dark", icon: Moon },
                    { value: "system", label: "System", icon: Monitor },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <label
                      key={item.value}
                      htmlFor={`settings-theme-${item.value}`}
                      className={`cursor-pointer min-h-[48px] flex items-center justify-center gap-1.5 rounded-2xl border px-2 py-2 text-xs font-bold transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--focus-ring)] has-[:focus-visible]:outline-offset-2 ${
                        watchedTheme === item.value
                          ? "border-[var(--accent-primary)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)]"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.label}</span>
                      <input
                        id={`settings-theme-${item.value}`}
                        type="radio"
                        value={item.value}
                        {...form.register("theme")}
                        onChange={() => {
                          form.setValue("theme", item.value);
                          updateProfile({ theme: item.value });
                        }}
                        className="sr-only"
                      />
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </Card>

        {/* Nutrition & Workout Targets Card */}
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Fixed Daily Calorie & Macro Targets
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Workouts do not add calories back to your daily intake budget.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <Label htmlFor="settings-kcal">Daily Calorie Target (kcal)</Label>
              <Input
                id="settings-kcal"
                type="number"
                className="tabular-nums"
                {...form.register("calorie_target_kcal")}
              />
              {form.formState.errors.calorie_target_kcal && (
                <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                  {form.formState.errors.calorie_target_kcal.message}
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="settings-rest">Default Rest Timer (sec)</Label>
              <Input
                id="settings-rest"
                type="number"
                className="tabular-nums"
                {...form.register("default_rest_sec")}
              />
              {form.formState.errors.default_rest_sec && (
                <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                  {form.formState.errors.default_rest_sec.message}
                </p>
              )}
            </div>

            <div id="timezone-section">
              <div className="flex items-center justify-between mb-1">
                <Label htmlFor="settings-tz" className="mb-0">
                  Timezone (UTC Offset)
                </Label>
                {form.watch("timezone") !== detectedTimezone && (
                  <button
                    type="button"
                    onClick={() => {
                      form.setValue("timezone", detectedTimezone);
                      updateProfile({ timezone: detectedTimezone });
                      setSavedBanner(
                        `Timezone updated to ${formatTimezoneWithUtcOffset(detectedTimezone)}.`
                      );
                    }}
                    className="ui-btn rounded-full bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)] border border-[var(--accent-primary)]/40 px-2.5 py-1 text-xs font-bold hover:border-[var(--accent-primary)]"
                  >
                    Use Device Timezone
                  </button>
                )}
              </div>
              <Select
                id="settings-tz"
                {...form.register("timezone")}
                onChange={(e) => {
                  const nextTz = e.target.value;
                  form.setValue("timezone", nextTz);
                  updateProfile({ timezone: nextTz });
                  setSavedBanner(
                    `Timezone updated to ${formatTimezoneWithUtcOffset(nextTz)}.`
                  );
                }}
              >
                {tzOptions.map((tz) => (
                  <option key={tz} value={tz}>
                    {formatTimezoneWithUtcOffset(tz)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="settings-p">Protein Target (g)</Label>
              <Input
                id="settings-p"
                type="number"
                className="tabular-nums"
                {...form.register("protein_target_g")}
              />
              {form.formState.errors.protein_target_g && (
                <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                  {form.formState.errors.protein_target_g.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="settings-c">Carbs Target (g)</Label>
              <Input
                id="settings-c"
                type="number"
                className="tabular-nums"
                {...form.register("carbs_target_g")}
              />
              {form.formState.errors.carbs_target_g && (
                <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                  {form.formState.errors.carbs_target_g.message}
                </p>
              )}
            </div>
            <div>
              <Label htmlFor="settings-f">Fat Target (g)</Label>
              <Input
                id="settings-f"
                type="number"
                className="tabular-nums"
                {...form.register("fat_target_g")}
              />
              {form.formState.errors.fat_target_g && (
                <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
                  {form.formState.errors.fat_target_g.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary">
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>Save All Preferences</span>
            </Button>
          </div>
        </Card>
      </form>

      {/* PWA Home Screen Installation Guide & Account Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone
              className="h-5 w-5 text-[var(--accent-text)]"
              aria-hidden="true"
            />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Install CalGym on Home Screen (PWA)
            </h2>
          </div>
          <ul className="space-y-1.5 text-xs text-[var(--text-secondary)] list-disc pl-4">
            <li>
              <strong className="text-[var(--text-primary)]">iOS Safari:</strong>{" "}
              Tap the Share icon in the bottom bar, then choose{" "}
              <strong className="text-[var(--text-primary)]">
                Add to Home Screen
              </strong>
              .
            </li>
            <li>
              <strong className="text-[var(--text-primary)]">
                Android Chrome:
              </strong>{" "}
              Open the browser menu and tap{" "}
              <strong className="text-[var(--text-primary)]">Install app</strong>{" "}
              or{" "}
              <strong className="text-[var(--text-primary)]">
                Add to Home screen
              </strong>
              .
            </li>
          </ul>
        </Card>

        <Card className="space-y-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Account & Session
              </h2>
              <StatusTag tone={isDemoMode ? "warning" : "success"}>
                {isDemoMode ? "Local Demo Mode" : "Supabase Auth"}
              </StatusTag>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Signed in as:{" "}
              <strong className="text-[var(--text-primary)]">
                {profile.email}
              </strong>
            </p>
          </div>

          <Button
            type="button"
            variant="danger"
            onClick={signOutUser}
            className="w-full sm:w-auto self-start"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out of CalGym</span>
          </Button>
        </Card>
      </div>
    </div>
  );
}
