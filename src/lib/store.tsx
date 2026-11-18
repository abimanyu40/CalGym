"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  SEED_EXERCISES,
  type ExerciseItem,
  type MuscleGroup,
  type TrackingType,
} from "@/data/seed-exercises";
import type { WeightUnit } from "@/lib/units";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  getSafeTimeZone,
  isValidTimeZone,
} from "@/lib/dates";
import {
  compareSessionsNewestFirst,
  evaluateStrengthPRs,
} from "@/lib/fitness";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type ThemePreference = "light" | "dark" | "system";

export interface UserProfile {
  id: string;
  email: string;
  weight_unit: WeightUnit;
  timezone: string;
  calorie_target_kcal: number;
  protein_target_g: number;
  carbs_target_g: number;
  fat_target_g: number;
  default_rest_sec: number;
  theme: ThemePreference;
  onboarding_completed: boolean;
}

export interface FoodLogEntry {
  id: string;
  user_id: string;
  log_date: string;
  meal_type: MealType;
  name: string;
  servings: number;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  source: "manual" | "ai_photo" | "saved";
  created_at: string;
}

export interface SavedFoodEntry {
  id: string;
  user_id: string;
  name: string;
  serving_label: string;
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  created_at: string;
}

export interface WorkoutTemplateExerciseItem {
  id: string;
  exercise_id: string;
  sort_order: number;
  target_sets: number;
  target_reps: number;
  rest_sec: number;
}

export interface WorkoutTemplateItem {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  exercises: WorkoutTemplateExerciseItem[];
}

export interface WorkoutSetEntry {
  id: string;
  session_id: string;
  user_id: string;
  exercise_id: string;
  set_number: number;
  weight_kg: number | null;
  reps: number | null;
  duration_min: number | null;
  distance_km: number | null;
  completed: boolean;
  is_pr: boolean;
  created_at: string;
}

export interface WorkoutSessionEntry {
  id: string;
  user_id: string;
  template_id: string | null;
  name: string;
  started_at: string;
  ended_at: string | null;
  notes: string | null;
  sets: WorkoutSetEntry[];
}

export interface BodyMetricEntry {
  id: string;
  user_id: string;
  log_date: string;
  weight_kg: number;
  body_fat_pct: number | null;
  created_at: string;
}

interface CalGymContextValue {
  isReady: boolean;
  isDemoMode: boolean;
  dbSyncWarning: string | null;
  dismissDbSyncWarning: () => void;
  profile: UserProfile;
  exercises: ExerciseItem[];
  foodLogs: FoodLogEntry[];
  savedFoods: SavedFoodEntry[];
  templates: WorkoutTemplateItem[];
  workoutSessions: WorkoutSessionEntry[];
  bodyMetrics: BodyMetricEntry[];
  todayDateStr: string;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  addFoodLog: (
    entry: Omit<FoodLogEntry, "id" | "user_id" | "created_at">
  ) => Promise<void>;
  addFoodLogsBatch: (
    entries: Array<Omit<FoodLogEntry, "id" | "user_id" | "created_at">>
  ) => Promise<void>;
  deleteFoodLog: (id: string) => Promise<void>;
  copyFoodLogsFromDate: (fromDate: string, toDate: string) => Promise<number>;
  addSavedFood: (
    entry: Omit<SavedFoodEntry, "id" | "user_id" | "created_at">
  ) => Promise<void>;
  deleteSavedFood: (id: string) => Promise<void>;
  addCustomExercise: (input: {
    name: string;
    muscle_group: MuscleGroup;
    equipment: string;
    tracking_type: TrackingType;
  }) => Promise<ExerciseItem>;
  deleteCustomExercise: (
    id: string
  ) => Promise<{ ok: boolean; error?: string }>;
  createTemplate: (input: {
    name: string;
    exercises: Array<{
      exercise_id: string;
      target_sets: number;
      target_reps: number;
      rest_sec: number;
    }>;
  }) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  saveWorkoutSession: (input: {
    id?: string;
    template_id: string | null;
    name: string;
    started_at: string;
    ended_at: string;
    notes: string | null;
    sets: Array<{
      id?: string;
      exercise_id: string;
      set_number: number;
      weight_kg: number | null;
      reps: number | null;
      duration_min: number | null;
      distance_km: number | null;
      completed: boolean;
      created_at?: string;
    }>;
  }) => Promise<WorkoutSessionEntry>;
  deleteWorkoutSession: (id: string) => Promise<void>;
  addBodyMetric: (input: {
    log_date: string;
    weight_kg: number;
    body_fat_pct?: number | null;
  }) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const STORAGE_KEY = "calgym_v1_state";

function getStorageKeyForUser(userId: string | null | undefined): string {
  if (!userId || userId === "demo-user") return STORAGE_KEY;
  return `${STORAGE_KEY}_${userId}`;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function shouldKeepLocalOnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return true;
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const code = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();
  return (
    code === "42501" ||
    code === "PGRST205" ||
    msg.includes("permission denied") ||
    msg.includes("schema cache") ||
    msg.includes("failed to fetch") ||
    msg.includes("network")
  );
}

const STARTER_TEMPLATE_IDS = new Set([
  "20000000-0000-4000-8000-000000000001",
  "20000000-0000-4000-8000-000000000002",
  "20000000-0000-4000-8000-000000000003",
]);

const DEFAULT_TEMPLATES: WorkoutTemplateItem[] = [
  {
    id: "20000000-0000-4000-8000-000000000001",
    user_id: "demo-user",
    name: "Push Day (Chest, Shoulders, Triceps)",
    created_at: "2026-11-01T08:00:00.000Z",
    exercises: [
      {
        id: "30000000-0000-4000-8000-000000000001",
        exercise_id: "10000000-0000-4000-8000-000000000001",
        sort_order: 0,
        target_sets: 3,
        target_reps: 8,
        rest_sec: 120,
      },
      {
        id: "30000000-0000-4000-8000-000000000002",
        exercise_id: "10000000-0000-4000-8000-000000000002",
        sort_order: 1,
        target_sets: 3,
        target_reps: 10,
        rest_sec: 90,
      },
      {
        id: "30000000-0000-4000-8000-000000000003",
        exercise_id: "10000000-0000-4000-8000-000000000008",
        sort_order: 2,
        target_sets: 3,
        target_reps: 12,
        rest_sec: 60,
      },
      {
        id: "30000000-0000-4000-8000-000000000004",
        exercise_id: "10000000-0000-4000-8000-000000000012",
        sort_order: 3,
        target_sets: 3,
        target_reps: 12,
        rest_sec: 60,
      },
    ],
  },
  {
    id: "20000000-0000-4000-8000-000000000002",
    user_id: "demo-user",
    name: "Pull Day (Back, Biceps)",
    created_at: "2026-11-01T08:05:00.000Z",
    exercises: [
      {
        id: "30000000-0000-4000-8000-000000000005",
        exercise_id: "10000000-0000-4000-8000-000000000004",
        sort_order: 0,
        target_sets: 3,
        target_reps: 10,
        rest_sec: 90,
      },
      {
        id: "30000000-0000-4000-8000-000000000006",
        exercise_id: "10000000-0000-4000-8000-000000000005",
        sort_order: 1,
        target_sets: 3,
        target_reps: 10,
        rest_sec: 90,
      },
      {
        id: "30000000-0000-4000-8000-000000000007",
        exercise_id: "10000000-0000-4000-8000-000000000010",
        sort_order: 2,
        target_sets: 3,
        target_reps: 12,
        rest_sec: 60,
      },
    ],
  },
  {
    id: "20000000-0000-4000-8000-000000000003",
    user_id: "demo-user",
    name: "Legs & Cardio Conditioning",
    created_at: "2026-11-01T08:10:00.000Z",
    exercises: [
      {
        id: "30000000-0000-4000-8000-000000000008",
        exercise_id: "10000000-0000-4000-8000-000000000014",
        sort_order: 0,
        target_sets: 3,
        target_reps: 6,
        rest_sec: 150,
      },
      {
        id: "30000000-0000-4000-8000-000000000009",
        exercise_id: "10000000-0000-4000-8000-000000000016",
        sort_order: 1,
        target_sets: 3,
        target_reps: 8,
        rest_sec: 120,
      },
      {
        id: "30000000-0000-4000-8000-000000000010",
        exercise_id: "10000000-0000-4000-8000-000000000020",
        sort_order: 2,
        target_sets: 1,
        target_reps: 1,
        rest_sec: 60,
      },
    ],
  },
];

function createDefaultProfile(): UserProfile {
  return {
    id: "demo-user",
    email: "demo@calgym.local",
    weight_unit: "kg",
    timezone: DEFAULT_TIMEZONE,
    calorie_target_kcal: 2200,
    protein_target_g: 165,
    carbs_target_g: 220,
    fat_target_g: 70,
    default_rest_sec: 90,
    theme: "system",
    onboarding_completed: false,
  };
}

const CalGymContext = createContext<CalGymContextValue | null>(null);

export function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function CalGymProvider({ children }: { children: React.ReactNode }) {
  const supabaseConfigured = isSupabaseConfigured();
  const [isReady, setIsReady] = useState(false);
  const [dbSyncWarning, setDbSyncWarning] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile>(createDefaultProfile);
  const [customExercises, setCustomExercises] = useState<ExerciseItem[]>([]);
  const [foodLogs, setFoodLogs] = useState<FoodLogEntry[]>([]);
  const [savedFoods, setSavedFoods] = useState<SavedFoodEntry[]>([]);
  const [templates, setTemplates] =
    useState<WorkoutTemplateItem[]>(DEFAULT_TEMPLATES);
  const [deletedTemplateIds, setDeletedTemplateIds] = useState<string[]>([]);
  const [workoutSessions, setWorkoutSessions] = useState<WorkoutSessionEntry[]>(
    []
  );
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetricEntry[]>([]);

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const customExercisesRef = useRef(customExercises);
  customExercisesRef.current = customExercises;
  const foodLogsRef = useRef(foodLogs);
  foodLogsRef.current = foodLogs;
  const savedFoodsRef = useRef(savedFoods);
  savedFoodsRef.current = savedFoods;
  const templatesRef = useRef(templates);
  templatesRef.current = templates;
  const deletedTemplateIdsRef = useRef(deletedTemplateIds);
  deletedTemplateIdsRef.current = deletedTemplateIds;
  const workoutSessionsRef = useRef(workoutSessions);
  workoutSessionsRef.current = workoutSessions;
  const bodyMetricsRef = useRef(bodyMetrics);
  bodyMetricsRef.current = bodyMetrics;

  const dismissDbSyncWarning = useCallback(() => {
    setDbSyncWarning(null);
  }, []);

  const recordSupabaseError = useCallback(
    (
      error: { code?: string; message?: string } | null,
      action: string
    ): boolean => {
      if (!error) return false;
      const code = error.code ?? "";
      const msg = error.message ?? "Unknown database error";
      if (code === "42501" || msg.toLowerCase().includes("permission denied")) {
        setDbSyncWarning(
          "Supabase table permissions (GRANT) are missing on public schema. Your entries are saved in local browser storage right now. Run the 5-line GRANT snippet in your Supabase SQL Editor to enable cloud sync."
        );
      } else {
        setDbSyncWarning(`${action}: ${msg}`);
      }
      return true;
    },
    []
  );

  const exercises = useMemo(
    () => [...SEED_EXERCISES, ...customExercises],
    [customExercises]
  );

  const recomputeAllSessionPRs = useCallback(
    (
      sessions: WorkoutSessionEntry[],
      allExercises: ExerciseItem[]
    ): WorkoutSessionEntry[] => {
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

      const evaluated = evaluateStrengthPRs(flatSets);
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
    },
    []
  );

  // Apply light/dark/system class to <html> whenever profile.theme changes
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const resolvedDark =
        profile.theme === "dark" ||
        (profile.theme === "system" && media.matches);
      root.classList.toggle("dark", resolvedDark);
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [profile.theme]);

  // Initial state hydration from Supabase or localStorage, plus live auth state listener
  useEffect(() => {
    let active = true;
    let requestSeq = 0;
    let inFlightUserId: string | null = null;
    let loadedUserId: string | null = null;

    function hydrateFromLocalCache(storageKey: string, fallbackUser?: { id: string; email?: string }) {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.profile) {
            const rawTz = parsed.profile.timezone;
            const resolvedTz =
              rawTz && isValidTimeZone(rawTz)
                ? rawTz
                : getSafeTimeZone(DEFAULT_TIMEZONE);
            setProfile({
              ...createDefaultProfile(),
              ...parsed.profile,
              id: fallbackUser?.id ?? parsed.profile.id ?? "demo-user",
              email: fallbackUser?.email || parsed.profile.email || "demo@calgym.local",
              timezone: resolvedTz,
            });
          } else if (fallbackUser) {
            setProfile((prev) => ({
              ...prev,
              id: fallbackUser.id,
              email: fallbackUser.email || prev.email,
            }));
          }
          const cachedCustom = Array.isArray(parsed.customExercises)
            ? (parsed.customExercises as ExerciseItem[])
            : [];
          if (Array.isArray(parsed.customExercises))
            setCustomExercises(cachedCustom);
          if (Array.isArray(parsed.foodLogs)) {
            setFoodLogs(
              (parsed.foodLogs as FoodLogEntry[]).filter(
                (f) => !String(f.name ?? "").includes("[DEMO SAMPLE]")
              )
            );
          }
          if (Array.isArray(parsed.savedFoods))
            setSavedFoods(parsed.savedFoods);
          const restoredDeletedTemplateIds: string[] = Array.isArray(
            parsed.deletedTemplateIds
          )
            ? (parsed.deletedTemplateIds as string[])
            : Array.isArray(parsed.templates)
              ? Array.from(STARTER_TEMPLATE_IDS).filter(
                  (starterId) =>
                    !(parsed.templates as WorkoutTemplateItem[]).some(
                      (t) => t.id === starterId
                    )
                )
              : [];
          deletedTemplateIdsRef.current = restoredDeletedTemplateIds;
          setDeletedTemplateIds(restoredDeletedTemplateIds);
          if (Array.isArray(parsed.templates)) {
            const deletedSet = new Set(restoredDeletedTemplateIds);
            const customOnly = (parsed.templates as WorkoutTemplateItem[]).filter(
              (t) => !STARTER_TEMPLATE_IDS.has(t.id) && !deletedSet.has(t.id)
            );
            const starterRemaining = DEFAULT_TEMPLATES.filter(
              (t) => !deletedSet.has(t.id)
            );
            setTemplates([...starterRemaining, ...customOnly]);
          }
          if (Array.isArray(parsed.workoutSessions)) {
            const cleanSessions = (
              parsed.workoutSessions as WorkoutSessionEntry[]
            ).filter((s) => !String(s.name ?? "").includes("[DEMO SAMPLE]"));
            setWorkoutSessions(
              recomputeAllSessionPRs(cleanSessions, [
                ...SEED_EXERCISES,
                ...cachedCustom,
              ])
            );
          }
          if (Array.isArray(parsed.bodyMetrics)) {
            setBodyMetrics(parsed.bodyMetrics as BodyMetricEntry[]);
          }
          return;
        }
      } catch {
        // Ignore malformed localStorage
      }
      if (fallbackUser) {
        setProfile((prev) => ({
          ...prev,
          id: fallbackUser.id,
          email: fallbackUser.email || prev.email,
        }));
      }
    }

    async function loadForUser(authUser?: { id: string; email?: string } | null) {
      if (!supabaseConfigured) {
        hydrateFromLocalCache(STORAGE_KEY);
        if (active) setIsReady(true);
        return;
      }

      if (
        authUser?.id &&
        (inFlightUserId === authUser.id || loadedUserId === authUser.id)
      ) {
        return;
      }

      const seq = ++requestSeq;
      try {
        const supabase = createSupabaseBrowserClient();
        let user = authUser;
        if (user === undefined) {
          const { data } = await supabase.auth.getUser();
          user = data.user;
        }

        if (!active || seq !== requestSeq) return;

        if (!user) {
          inFlightUserId = null;
          loadedUserId = null;
          if (active) setIsReady(true);
          return;
        }

        inFlightUserId = user.id;
        const userStorageKey = getStorageKeyForUser(user.id);
        // Hydrate immediately from per-user local cache so offline or 42501 states keep user data
        hydrateFromLocalCache(userStorageKey, {
          id: user.id,
          email: user.email,
        });

        const [
          profileRes,
          customExRes,
          foodRes,
          savedFoodRes,
          tplRes,
          tplExRes,
          sessRes,
          metricsRes,
        ] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
          supabase.from("exercises").select("*").eq("is_custom", true),
          supabase
            .from("food_logs")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),
          supabase
            .from("saved_foods")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(500),
          supabase
            .from("workout_templates")
            .select("*")
            .order("created_at", { ascending: true }),
          supabase
            .from("workout_template_exercises")
            .select("*")
            .order("sort_order", { ascending: true }),
          supabase
            .from("workout_sessions")
            .select("*")
            .order("started_at", { ascending: false })
            .limit(250),
          supabase
            .from("body_metrics")
            .select("*")
            .order("log_date", { ascending: false })
            .limit(365),
        ]);

        if (!active || seq !== requestSeq) return;

        if (profileRes.error) {
          inFlightUserId = null;
          recordSupabaseError(profileRes.error, "Database sync warning");
          return;
        }

        const firstTableError =
          customExRes.error ||
          foodRes.error ||
          savedFoodRes.error ||
          tplRes.error ||
          tplExRes.error ||
          sessRes.error ||
          metricsRes.error;
        if (firstTableError) {
          recordSupabaseError(firstTableError, "Partial database sync warning");
        } else {
          setDbSyncWarning(null);
        }

        if (profileRes.data) {
          const dbTz = profileRes.data.timezone;
          const resolvedTz =
            dbTz && isValidTimeZone(dbTz)
              ? dbTz
              : getSafeTimeZone(DEFAULT_TIMEZONE);

          setProfile({
            id: user.id,
            email: profileRes.data.email || user.email || "",
            weight_unit: profileRes.data.weight_unit ?? "kg",
            timezone: resolvedTz,
            calorie_target_kcal: profileRes.data.calorie_target_kcal ?? 2200,
            protein_target_g: profileRes.data.protein_target_g ?? 165,
            carbs_target_g: profileRes.data.carbs_target_g ?? 220,
            fat_target_g: profileRes.data.fat_target_g ?? 70,
            default_rest_sec: profileRes.data.default_rest_sec ?? 90,
            theme: profileRes.data.theme ?? "system",
            onboarding_completed: Boolean(profileRes.data.onboarding_completed),
          });
        } else {
          // Ensure user_id is always the authenticated UUID even if trigger did not run yet
          setProfile((prev) => ({
            ...prev,
            id: user.id,
            email: user.email || prev.email,
          }));
        }

        const loadedCustomExercises = (customExRes.data ?? []) as ExerciseItem[];
        if (customExRes.data) {
          setCustomExercises(loadedCustomExercises);
        }
        if (foodRes.data) {
          const demoFoodIds = foodRes.data
            .filter((f) => String(f.name ?? "").includes("[DEMO SAMPLE]"))
            .map((f) => f.id);
          if (demoFoodIds.length > 0) {
            void supabase.from("food_logs").delete().in("id", demoFoodIds);
          }
          const chronologicalFoods = [...foodRes.data]
            .filter((f) => !String(f.name ?? "").includes("[DEMO SAMPLE]"))
            .reverse()
            .map((f) => ({
              ...f,
              servings: Number(f.servings),
              calories_kcal: Number(f.calories_kcal),
              protein_g: Number(f.protein_g),
              carbs_g: Number(f.carbs_g),
              fat_g: Number(f.fat_g),
            })) as FoodLogEntry[];
          setFoodLogs(chronologicalFoods);
        }
        if (savedFoodRes.data) {
          setSavedFoods(
            savedFoodRes.data.map((f) => ({
              ...f,
              calories_kcal: Number(f.calories_kcal),
              protein_g: Number(f.protein_g),
              carbs_g: Number(f.carbs_g),
              fat_g: Number(f.fat_g),
            })) as SavedFoodEntry[]
          );
        }
        if (tplRes.data) {
          const tplExByTemplate = new Map<string, WorkoutTemplateItem["exercises"]>();
          for (const te of tplExRes.data ?? []) {
            const list = tplExByTemplate.get(te.template_id) ?? [];
            list.push({
              id: te.id,
              exercise_id: te.exercise_id,
              sort_order: te.sort_order,
              target_sets: te.target_sets,
              target_reps: te.target_reps,
              rest_sec: te.rest_sec,
            });
            tplExByTemplate.set(te.template_id, list);
          }
          const deletedSet = new Set(deletedTemplateIdsRef.current);
          const loadedTemplates: WorkoutTemplateItem[] = tplRes.data
            .filter(
              (t) => !STARTER_TEMPLATE_IDS.has(t.id) && !deletedSet.has(t.id)
            )
            .map((t) => ({
              id: t.id,
              user_id: t.user_id,
              name: t.name,
              created_at: t.created_at,
              exercises: tplExByTemplate.get(t.id) ?? [],
            }));
          const starterRemaining = DEFAULT_TEMPLATES.filter(
            (t) => !deletedSet.has(t.id)
          );
          setTemplates([...starterRemaining, ...loadedTemplates]);
        }
        if (sessRes.data) {
          const demoSessIds = sessRes.data
            .filter((s) => String(s.name ?? "").includes("[DEMO SAMPLE]"))
            .map((s) => s.id);
          if (demoSessIds.length > 0) {
            void supabase
              .from("workout_sessions")
              .delete()
              .in("id", demoSessIds);
          }
          const cleanSessionRows = sessRes.data.filter(
            (s) => !String(s.name ?? "").includes("[DEMO SAMPLE]")
          );
          const setsBySession = new Map<string, WorkoutSetEntry[]>();
          const sessionIds = cleanSessionRows.map((s) => s.id);
          for (let i = 0; i < sessionIds.length; i += 100) {
            const chunk = sessionIds.slice(i, i + 100);
            const { data: chunkSets, error: setsErr } = await supabase
              .from("workout_sets")
              .select("*")
              .in("session_id", chunk)
              .order("set_number", { ascending: true });
            if (setsErr) {
              recordSupabaseError(setsErr, "Partial database sync warning");
              break;
            }
            for (const st of (chunkSets ?? []) as WorkoutSetEntry[]) {
              const bucket = setsBySession.get(st.session_id) ?? [];
              bucket.push(st);
              setsBySession.set(st.session_id, bucket);
            }
          }
          if (!active || seq !== requestSeq) return;

          const assembled = cleanSessionRows.map((s) => ({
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
          setWorkoutSessions(
            recomputeAllSessionPRs(assembled, [
              ...SEED_EXERCISES,
              ...loadedCustomExercises,
            ])
          );
        }
        if (metricsRes.data) {
          const sortedMetrics = (
            metricsRes.data.map((m) => ({
              ...m,
              weight_kg: Number(m.weight_kg),
              body_fat_pct:
                m.body_fat_pct !== null ? Number(m.body_fat_pct) : null,
            })) as BodyMetricEntry[]
          ).sort((a, b) => a.log_date.localeCompare(b.log_date));
          setBodyMetrics(sortedMetrics);
        }
        loadedUserId = user.id;
      } finally {
        inFlightUserId = null;
        if (active && seq === requestSeq) setIsReady(true);
      }
    }

    loadForUser();

    let unsubscribe: (() => void) | null = null;
    if (supabaseConfigured) {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN" && session?.user) {
          loadForUser(session.user);
        } else if (event === "SIGNED_OUT") {
          requestSeq += 1;
          inFlightUserId = null;
          loadedUserId = null;
          setProfile(createDefaultProfile());
          setCustomExercises([]);
          setFoodLogs([]);
          setSavedFoods([]);
          deletedTemplateIdsRef.current = [];
          setDeletedTemplateIds([]);
          setTemplates(DEFAULT_TEMPLATES);
          setWorkoutSessions([]);
          setBodyMetrics([]);
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [supabaseConfigured, recordSupabaseError, recomputeAllSessionPRs]);

  // Persist state to per-user localStorage cache so entries survive reloads even offline or before GRANTs
  useEffect(() => {
    if (!isReady) return;
    try {
      const storageKey = supabaseConfigured
        ? getStorageKeyForUser(profile.id)
        : STORAGE_KEY;
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          profile,
          customExercises,
          foodLogs,
          savedFoods,
          templates,
          deletedTemplateIds,
          workoutSessions,
          bodyMetrics,
        })
      );
    } catch {
      // Storage quota full
    }
  }, [
    isReady,
    supabaseConfigured,
    profile,
    customExercises,
    foodLogs,
    savedFoods,
    templates,
    deletedTemplateIds,
    workoutSessions,
    bodyMetrics,
  ]);

  const [todayDateStr, setTodayDateStr] = useState(() =>
    getLocalDateString(new Date(), DEFAULT_TIMEZONE)
  );

  useEffect(() => {
    const syncToday = () => {
      const next = getLocalDateString(new Date(), profile.timezone);
      setTodayDateStr((prev) => (prev === next ? prev : next));
    };
    syncToday();
    const intervalId = window.setInterval(syncToday, 30_000);
    document.addEventListener("visibilitychange", syncToday);
    window.addEventListener("focus", syncToday);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", syncToday);
      window.removeEventListener("focus", syncToday);
    };
  }, [profile.timezone]);

  const resolveAuthenticatedUserId = useCallback(async (): Promise<{
    id: string;
    email: string;
  }> => {
    const current = profileRef.current;
    if (isValidUuid(current.id)) {
      return { id: current.id, email: current.email };
    }
    if (supabaseConfigured) {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        setProfile((prev) => {
          const next = {
            ...prev,
            id: user.id,
            email: user.email || prev.email,
          };
          profileRef.current = next;
          return next;
        });
        return { id: user.id, email: user.email ?? "" };
      }
    }
    return { id: current.id, email: current.email };
  }, [supabaseConfigured]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const prevProfile = profileRef.current;
      const nextProfile = { ...prevProfile, ...patch };
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      if (supabaseConfigured) {
        const { id: userId, email } = await resolveAuthenticatedUserId();
        if (!isValidUuid(userId)) return;
        const latest = profileRef.current;
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("profiles").upsert(
          {
            id: userId,
            email: email || latest.email,
            weight_unit: latest.weight_unit,
            timezone: latest.timezone,
            calorie_target_kcal: latest.calorie_target_kcal,
            protein_target_g: latest.protein_target_g,
            carbs_target_g: latest.carbs_target_g,
            fat_target_g: latest.fat_target_g,
            default_rest_sec: latest.default_rest_sec,
            theme: latest.theme,
            onboarding_completed: latest.onboarding_completed,
          },
          { onConflict: "id" }
        );
        if (error) {
          recordSupabaseError(error, "Failed to sync profile");
          if (!shouldKeepLocalOnError(error) && profileRef.current === nextProfile) {
            profileRef.current = prevProfile;
            setProfile(prevProfile);
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const addFoodLog = useCallback(
    async (entry: Omit<FoodLogEntry, "id" | "user_id" | "created_at">) => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const newEntry: FoodLogEntry = {
        ...entry,
        id: makeId(),
        user_id: userId,
        created_at: new Date().toISOString(),
      };
      const prevLogs = foodLogsRef.current;
      setFoodLogs((prev) => [...prev, newEntry]);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").insert(newEntry);
        if (error) {
          recordSupabaseError(error, "Failed to sync food log");
          if (!shouldKeepLocalOnError(error)) {
            setFoodLogs(prevLogs);
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const addFoodLogsBatch = useCallback(
    async (
      entries: Array<Omit<FoodLogEntry, "id" | "user_id" | "created_at">>
    ) => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const now = new Date().toISOString();
      const created: FoodLogEntry[] = entries.map((e) => ({
        ...e,
        id: makeId(),
        user_id: userId,
        created_at: now,
      }));
      const prevLogs = foodLogsRef.current;
      setFoodLogs((prev) => [...prev, ...created]);
      if (supabaseConfigured && created.length > 0 && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").insert(created);
        if (error) {
          recordSupabaseError(error, "Failed to sync food logs");
          if (!shouldKeepLocalOnError(error)) {
            setFoodLogs(prevLogs);
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const deleteFoodLog = useCallback(
    async (id: string) => {
      const prevLogs = foodLogsRef.current;
      setFoodLogs((prev) => prev.filter((item) => item.id !== id));
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").delete().eq("id", id);
        if (error) {
          recordSupabaseError(error, "Failed to delete food log");
          if (!shouldKeepLocalOnError(error)) {
            setFoodLogs(prevLogs);
          }
        }
      }
    },
    [supabaseConfigured, recordSupabaseError]
  );

  const copyFoodLogsFromDate = useCallback(
    async (fromDate: string, toDate: string): Promise<number> => {
      const sourceItems = foodLogsRef.current.filter(
        (f) => f.log_date === fromDate
      );
      if (sourceItems.length === 0) return 0;

      const batch = sourceItems.map((item) => ({
        log_date: toDate,
        meal_type: item.meal_type,
        name: item.name,
        servings: item.servings,
        calories_kcal: item.calories_kcal,
        protein_g: item.protein_g,
        carbs_g: item.carbs_g,
        fat_g: item.fat_g,
        source: item.source,
      }));

      await addFoodLogsBatch(batch);
      return batch.length;
    },
    [addFoodLogsBatch]
  );

  const addSavedFood = useCallback(
    async (entry: Omit<SavedFoodEntry, "id" | "user_id" | "created_at">) => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const created: SavedFoodEntry = {
        ...entry,
        id: makeId(),
        user_id: userId,
        created_at: new Date().toISOString(),
      };
      const prevSaved = savedFoodsRef.current;
      setSavedFoods((prev) => [created, ...prev]);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("saved_foods").insert(created);
        if (error) {
          recordSupabaseError(error, "Failed to sync saved food");
          if (!shouldKeepLocalOnError(error)) {
            setSavedFoods(prevSaved);
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const deleteSavedFood = useCallback(
    async (id: string) => {
      const prevSaved = savedFoodsRef.current;
      setSavedFoods((prev) => prev.filter((f) => f.id !== id));
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("saved_foods").delete().eq("id", id);
        if (error) {
          recordSupabaseError(error, "Failed to delete saved food");
          if (!shouldKeepLocalOnError(error)) {
            setSavedFoods(prevSaved);
          }
        }
      }
    },
    [supabaseConfigured, recordSupabaseError]
  );

  const addCustomExercise = useCallback(
    async (input: {
      name: string;
      muscle_group: MuscleGroup;
      equipment: string;
      tracking_type: TrackingType;
    }): Promise<ExerciseItem> => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const created: ExerciseItem = {
        id: makeId(),
        user_id: userId,
        name: input.name.trim(),
        muscle_group: input.muscle_group,
        equipment: input.equipment.trim(),
        tracking_type: input.tracking_type,
        image_url: null,
        is_custom: true,
      };
      const prevCustom = customExercisesRef.current;
      setCustomExercises((prev) => [...prev, created]);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("exercises").insert(created);
        if (error) {
          recordSupabaseError(error, "Failed to sync custom exercise");
          if (!shouldKeepLocalOnError(error)) {
            setCustomExercises(prevCustom);
          }
        }
      }
      return created;
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const deleteCustomExercise = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      const usedInSessions = workoutSessionsRef.current.some((sess) =>
        sess.sets.some((st) => st.exercise_id === id)
      );
      const usedInTemplates = templatesRef.current.some((tpl) =>
        tpl.exercises.some((te) => te.exercise_id === id)
      );
      if (usedInSessions || usedInTemplates) {
        return {
          ok: false,
          error:
            "Cannot delete this custom exercise because existing workouts or routine templates still use it.",
        };
      }

      const prevCustom = customExercisesRef.current;
      setCustomExercises((prev) => prev.filter((ex) => ex.id !== id));
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("exercises")
          .delete()
          .eq("id", id)
          .eq("is_custom", true);
        if (error) {
          recordSupabaseError(error, "Failed to delete custom exercise");
          if (!shouldKeepLocalOnError(error)) {
            setCustomExercises(prevCustom);
            return {
              ok: false,
              error:
                error.code === "23503"
                  ? "Cannot delete this custom exercise because logged workout sets reference it."
                  : error.message || "Failed to delete custom exercise.",
            };
          }
        }
      }
      return { ok: true };
    },
    [supabaseConfigured, recordSupabaseError]
  );

  const createTemplate = useCallback(
    async (input: {
      name: string;
      exercises: Array<{
        exercise_id: string;
        target_sets: number;
        target_reps: number;
        rest_sec: number;
      }>;
    }) => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const tplId = makeId();
      const now = new Date().toISOString();
      const created: WorkoutTemplateItem = {
        id: tplId,
        user_id: userId,
        name: input.name.trim(),
        created_at: now,
        exercises: input.exercises.map((ex, idx) => ({
          id: makeId(),
          exercise_id: ex.exercise_id,
          sort_order: idx,
          target_sets: ex.target_sets,
          target_reps: ex.target_reps,
          rest_sec: ex.rest_sec,
        })),
      };

      const prevTemplates = templatesRef.current;
      setTemplates((prev) => [...prev, created]);

      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error: tplErr } = await supabase.from("workout_templates").insert({
          id: created.id,
          user_id: created.user_id,
          name: created.name,
          created_at: created.created_at,
        });
        if (tplErr) {
          recordSupabaseError(tplErr, "Failed to sync workout template");
          if (!shouldKeepLocalOnError(tplErr)) {
            setTemplates(prevTemplates);
          }
          return;
        }
        if (created.exercises.length > 0) {
          const { error: tplExErr } = await supabase
            .from("workout_template_exercises")
            .insert(
              created.exercises.map((e) => ({
                id: e.id,
                user_id: userId,
                template_id: created.id,
                exercise_id: e.exercise_id,
                sort_order: e.sort_order,
                target_sets: e.target_sets,
                target_reps: e.target_reps,
                rest_sec: e.rest_sec,
              }))
            );
          if (tplExErr) {
            recordSupabaseError(tplExErr, "Failed to sync template exercises");
            if (!shouldKeepLocalOnError(tplExErr)) {
              setTemplates(prevTemplates);
              void supabase.from("workout_templates").delete().eq("id", created.id);
            }
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      const prevTemplates = templatesRef.current;
      const prevDeletedIds = deletedTemplateIdsRef.current;
      const nextTemplates = prevTemplates.filter((t) => t.id !== id);
      const nextDeletedIds = prevDeletedIds.includes(id)
        ? prevDeletedIds
        : [...prevDeletedIds, id];

      templatesRef.current = nextTemplates;
      deletedTemplateIdsRef.current = nextDeletedIds;
      setTemplates(nextTemplates);
      setDeletedTemplateIds(nextDeletedIds);

      // Flush immediately to localStorage so a quick reload never resurrects the deleted template.
      try {
        const storageKey = supabaseConfigured
          ? getStorageKeyForUser(profileRef.current.id)
          : STORAGE_KEY;
        window.localStorage.setItem(
          storageKey,
          JSON.stringify({
            profile: profileRef.current,
            customExercises: customExercisesRef.current,
            foodLogs: foodLogsRef.current,
            savedFoods: savedFoodsRef.current,
            templates: nextTemplates,
            deletedTemplateIds: nextDeletedIds,
            workoutSessions: workoutSessionsRef.current,
            bodyMetrics: bodyMetricsRef.current,
          })
        );
      } catch {
        // Storage quota full
      }

      if (
        supabaseConfigured &&
        !STARTER_TEMPLATE_IDS.has(id) &&
        isValidUuid(id)
      ) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("workout_templates")
          .delete()
          .eq("id", id);
        if (error) {
          recordSupabaseError(error, "Failed to delete workout template");
          if (!shouldKeepLocalOnError(error)) {
            templatesRef.current = prevTemplates;
            deletedTemplateIdsRef.current = prevDeletedIds;
            setTemplates(prevTemplates);
            setDeletedTemplateIds(prevDeletedIds);
          }
        }
      }
    },
    [supabaseConfigured, recordSupabaseError]
  );

  const saveWorkoutSession = useCallback(
    async (input: {
      id?: string;
      template_id: string | null;
      name: string;
      started_at: string;
      ended_at: string;
      notes: string | null;
      sets: Array<{
        id?: string;
        exercise_id: string;
        set_number: number;
        weight_kg: number | null;
        reps: number | null;
        duration_min: number | null;
        distance_km: number | null;
        completed: boolean;
        created_at?: string;
      }>;
    }): Promise<WorkoutSessionEntry> => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const sessionId = isValidUuid(input.id) ? input.id : makeId();
      const startedMs = Date.parse(input.started_at);
      const fallbackBaseMs = Number.isFinite(startedMs) ? startedMs : Date.now();
      const dbTemplateId =
        input.template_id &&
        isValidUuid(input.template_id) &&
        !STARTER_TEMPLATE_IDS.has(input.template_id)
          ? input.template_id
          : null;

      const rawSession: WorkoutSessionEntry = {
        id: sessionId,
        user_id: userId,
        template_id: dbTemplateId,
        name: input.name.trim() || "Workout Session",
        started_at: input.started_at,
        ended_at: input.ended_at,
        notes: input.notes,
        sets: input.sets.map((s, idx) => ({
          id: isValidUuid(s.id) ? s.id : makeId(),
          session_id: sessionId,
          user_id: userId,
          exercise_id: s.exercise_id,
          set_number: s.set_number || idx + 1,
          weight_kg: s.weight_kg,
          reps: s.reps,
          duration_min: s.duration_min,
          distance_km: s.distance_km,
          completed: s.completed,
          is_pr: false,
          created_at:
            s.created_at ?? new Date(fallbackBaseMs + idx).toISOString(),
        })),
      };

      const prevSessions = workoutSessionsRef.current;
      const previousSession = prevSessions.find((s) => s.id === sessionId);
      const withoutCurrent = prevSessions.filter((s) => s.id !== sessionId);
      const sortedSessions = [rawSession, ...withoutCurrent].sort(
        compareSessionsNewestFirst
      );
      const allExercises = [...SEED_EXERCISES, ...customExercisesRef.current];
      const recomputed = recomputeAllSessionPRs(sortedSessions, allExercises);
      const savedResult =
        recomputed.find((s) => s.id === sessionId) ?? rawSession;

      setWorkoutSessions(recomputed);

      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error: sessErr } = await supabase.from("workout_sessions").upsert({
          id: savedResult.id,
          user_id: savedResult.user_id,
          template_id: savedResult.template_id,
          name: savedResult.name,
          started_at: savedResult.started_at,
          ended_at: savedResult.ended_at,
          notes: savedResult.notes,
        });
        if (sessErr) {
          recordSupabaseError(sessErr, "Failed to sync workout session");
          if (!shouldKeepLocalOnError(sessErr)) {
            setWorkoutSessions(prevSessions);
            return savedResult;
          }
        }

        if (!sessErr) {
          if (savedResult.sets.length > 0) {
            const { error: setsErr } = await supabase
              .from("workout_sets")
              .upsert(savedResult.sets, { onConflict: "id" });
            if (setsErr) {
              recordSupabaseError(setsErr, "Failed to sync workout sets");
              if (!shouldKeepLocalOnError(setsErr)) {
                setWorkoutSessions(prevSessions);
                if (!previousSession) {
                  void supabase
                    .from("workout_sessions")
                    .delete()
                    .eq("id", savedResult.id);
                }
                return savedResult;
              }
            }
          }

          if (previousSession) {
            const keptIds = new Set(savedResult.sets.map((s) => s.id));
            const removedSetIds = previousSession.sets
              .map((s) => s.id)
              .filter((id) => isValidUuid(id) && !keptIds.has(id));
            if (removedSetIds.length > 0) {
              const { error: delErr } = await supabase
                .from("workout_sets")
                .delete()
                .in("id", removedSetIds);
              if (delErr) {
                recordSupabaseError(delErr, "Failed to remove deleted workout sets");
              }
            }
          }
        }
      }

      return savedResult;
    },
    [
      recomputeAllSessionPRs,
      supabaseConfigured,
      resolveAuthenticatedUserId,
      recordSupabaseError,
    ]
  );

  const deleteWorkoutSession = useCallback(
    async (id: string) => {
      const prevSessions = workoutSessionsRef.current;
      const allExercises = [...SEED_EXERCISES, ...customExercisesRef.current];
      setWorkoutSessions((prev) =>
        recomputeAllSessionPRs(
          prev.filter((s) => s.id !== id),
          allExercises
        )
      );
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("workout_sessions")
          .delete()
          .eq("id", id);
        if (error) {
          recordSupabaseError(error, "Failed to delete workout session");
          if (!shouldKeepLocalOnError(error)) {
            setWorkoutSessions(prevSessions);
          }
        }
      }
    },
    [recomputeAllSessionPRs, supabaseConfigured, recordSupabaseError]
  );

  const addBodyMetric = useCallback(
    async (input: {
      log_date: string;
      weight_kg: number;
      body_fat_pct?: number | null;
    }) => {
      const { id: userId } = await resolveAuthenticatedUserId();
      const prevMetrics = bodyMetricsRef.current;
      const existing = prevMetrics.find((m) => m.log_date === input.log_date);
      const entry: BodyMetricEntry = {
        id: existing && isValidUuid(existing.id) ? existing.id : makeId(),
        user_id: userId,
        log_date: input.log_date,
        weight_kg: input.weight_kg,
        body_fat_pct: input.body_fat_pct ?? null,
        created_at: existing?.created_at ?? new Date().toISOString(),
      };
      setBodyMetrics((prev) => {
        const filtered = prev.filter((m) => m.log_date !== input.log_date);
        return [...filtered, entry].sort((a, b) =>
          a.log_date.localeCompare(b.log_date)
        );
      });
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("body_metrics")
          .upsert(entry, { onConflict: "user_id,log_date" });
        let writeErr = error;
        if (error?.code === "42P10") {
          const { error: fallbackErr } = await supabase
            .from("body_metrics")
            .insert(entry);
          writeErr = fallbackErr;
        }
        if (writeErr) {
          recordSupabaseError(writeErr, "Failed to sync body metric");
          if (!shouldKeepLocalOnError(writeErr)) {
            setBodyMetrics(prevMetrics);
          }
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, recordSupabaseError]
  );

  const signOutUser = useCallback(async () => {
    if (supabaseConfigured) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } else if (typeof document !== "undefined") {
      document.cookie =
        "calgym_demo_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    }
    window.location.href = "/login";
  }, [supabaseConfigured]);

  const value = useMemo<CalGymContextValue>(
    () => ({
      isReady,
      isDemoMode: !supabaseConfigured,
      dbSyncWarning,
      dismissDbSyncWarning,
      profile,
      exercises,
      foodLogs,
      savedFoods,
      templates,
      workoutSessions,
      bodyMetrics,
      todayDateStr,
      updateProfile,
      addFoodLog,
      addFoodLogsBatch,
      deleteFoodLog,
      copyFoodLogsFromDate,
      addSavedFood,
      deleteSavedFood,
      addCustomExercise,
      deleteCustomExercise,
      createTemplate,
      deleteTemplate,
      saveWorkoutSession,
      deleteWorkoutSession,
      addBodyMetric,
      signOutUser,
    }),
    [
      isReady,
      supabaseConfigured,
      dbSyncWarning,
      dismissDbSyncWarning,
      profile,
      exercises,
      foodLogs,
      savedFoods,
      templates,
      workoutSessions,
      bodyMetrics,
      todayDateStr,
      updateProfile,
      addFoodLog,
      addFoodLogsBatch,
      deleteFoodLog,
      copyFoodLogsFromDate,
      addSavedFood,
      deleteSavedFood,
      addCustomExercise,
      deleteCustomExercise,
      createTemplate,
      deleteTemplate,
      saveWorkoutSession,
      deleteWorkoutSession,
      addBodyMetric,
      signOutUser,
    ]
  );

  return (
    <CalGymContext.Provider value={value}>{children}</CalGymContext.Provider>
  );
}

export function useCalGym() {
  const ctx = useContext(CalGymContext);
  if (!ctx) {
    throw new Error("useCalGym must be used inside CalGymProvider");
  }
  return ctx;
}
