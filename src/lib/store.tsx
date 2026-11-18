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
import { useRouter } from "next/navigation";
import {
  SEED_EXERCISES,
  type ExerciseItem,
  type MuscleGroup,
  type TrackingType,
} from "@/data/seed-exercises";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  getSafeTimeZone,
  isValidTimeZone,
  shiftLocalDate,
} from "@/lib/dates";
import {
  compareSessionsNewestFirst,
  type ExerciseLastSessionSummary,
} from "@/lib/fitness";
import {
  buildBaselineLookupMaps,
  buildWorkoutSessionRpcPayload,
  isMissingRpcError,
  mergeBodyMetricsByDate,
  mergeFoodLogsById,
  parseExerciseBaselines,
  recomputeSessionPRsWithBaselines,
} from "@/lib/store-sync";
import {
  assembleWorkoutSessions,
  fetchHistoryRangeData,
  fetchPagedRows,
  fetchSetsForSessions,
  normalizeFoodRows,
  normalizeMetricRows,
  type HistoryScope,
} from "@/lib/store-history";
import {
  createDefaultProfile,
  DEFAULT_TEMPLATES,
  getDeletedTemplatesKeyForUser,
  getStorageKeyForUser,
  INITIAL_HISTORY_WINDOW_DAYS,
  LOCAL_CACHE_MAX_FOOD_LOGS,
  LOCAL_CACHE_MAX_METRICS,
  LOCAL_CACHE_MAX_SESSIONS,
  readPersistedDeletedTemplateIds,
  resolveRestoredDeletedTemplateIds,
  STARTER_TEMPLATE_IDS,
  STORAGE_KEY,
  type UserProfile,
  type WorkoutTemplateItem,
  writePersistedDeletedTemplateIds,
} from "@/lib/store-persistence";
import {
  DEMO_SESSION_COOKIE,
  isSupabaseConfigured,
} from "@/lib/supabase/config";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";
export type { WorkoutTemplateItem };
export { resolveRestoredDeletedTemplateIds };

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

interface SavedFoodEntry {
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
  historyTruncated: boolean;
  profile: UserProfile;
  exercises: ExerciseItem[];
  foodLogs: FoodLogEntry[];
  savedFoods: SavedFoodEntry[];
  templates: WorkoutTemplateItem[];
  workoutSessions: WorkoutSessionEntry[];
  bodyMetrics: BodyMetricEntry[];
  historicalLastByExercise: ReadonlyMap<string, ExerciseLastSessionSummary>;
  todayDateStr: string;
  updateProfile: (
    patch: Partial<UserProfile>
  ) => Promise<{ ok: boolean; error?: string }>;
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
  loadHistoryRange: (
    startDate: string,
    endDate: string,
    scope?: HistoryScope
  ) => Promise<void>;
  signOutUser: () => Promise<void>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

export function shouldKeepLocalOnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return true;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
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

export function makeId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      ""
    );
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error("Cryptographic UUID generation is unavailable.");
}

const CalGymContext = createContext<CalGymContextValue | null>(null);

export function CalGymProvider({ children }: { children: React.ReactNode }) {
  const supabaseConfigured = isSupabaseConfigured();
  const [isReady, setIsReady] = useState(false);
  const [dbSyncWarning, setDbSyncWarning] = useState<string | null>(null);
  const [historyTruncated, setHistoryTruncated] = useState(false);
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
  const [historicalLastByExercise, setHistoricalLastByExercise] = useState<
    ReadonlyMap<string, ExerciseLastSessionSummary>
  >(() => new Map());

  const router = useRouter();
  const profileRef = useRef(profile);
  const customExercisesRef = useRef(customExercises);
  const foodLogsRef = useRef(foodLogs);
  const savedFoodsRef = useRef(savedFoods);
  const templatesRef = useRef(templates);
  const deletedTemplateIdsRef = useRef(deletedTemplateIds);
  const workoutSessionsRef = useRef(workoutSessions);
  const bodyMetricsRef = useRef(bodyMetrics);
  const priorBest1RmRef = useRef<Map<string, number>>(new Map());
  const loadedRangeKeysRef = useRef<Set<string>>(new Set());
  const inFlightRangesRef = useRef<Set<string>>(new Set());
  const coveredWindowRef = useRef<{ minStart: string; maxEnd: string } | null>(
    null
  );
  const coveredFoodWindowRef = useRef<{
    minStart: string;
    maxEnd: string;
  } | null>(null);

  useEffect(() => {
    profileRef.current = profile;
    customExercisesRef.current = customExercises;
    foodLogsRef.current = foodLogs;
    savedFoodsRef.current = savedFoods;
    templatesRef.current = templates;
    deletedTemplateIdsRef.current = deletedTemplateIds;
    workoutSessionsRef.current = workoutSessions;
    bodyMetricsRef.current = bodyMetrics;
  }, [
    profile,
    customExercises,
    foodLogs,
    savedFoods,
    templates,
    deletedTemplateIds,
    workoutSessions,
    bodyMetrics,
  ]);

  const dismissDbSyncWarning = useCallback(() => {
    setDbSyncWarning(null);
  }, []);

  const resetLocalState = useCallback(() => {
    loadedRangeKeysRef.current.clear();
    inFlightRangesRef.current.clear();
    coveredWindowRef.current = null;
    coveredFoodWindowRef.current = null;
    priorBest1RmRef.current = new Map();
    const defaultProf = createDefaultProfile();
    profileRef.current = defaultProf;
    customExercisesRef.current = [];
    foodLogsRef.current = [];
    savedFoodsRef.current = [];
    deletedTemplateIdsRef.current = [];
    templatesRef.current = DEFAULT_TEMPLATES;
    workoutSessionsRef.current = [];
    bodyMetricsRef.current = [];
    setHistoryTruncated(false);
    setHistoricalLastByExercise(new Map());
    setProfile(defaultProf);
    setCustomExercises([]);
    setFoodLogs([]);
    setSavedFoods([]);
    setDeletedTemplateIds([]);
    setTemplates(DEFAULT_TEMPLATES);
    setWorkoutSessions([]);
    setBodyMetrics([]);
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
    ): WorkoutSessionEntry[] =>
      recomputeSessionPRsWithBaselines(
        sessions,
        allExercises,
        priorBest1RmRef.current
      ),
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

    function hydrateFromLocalCache(
      storageKey: string,
      fallbackUser?: { id: string; email?: string }
    ) {
      const targetUserId = fallbackUser?.id ?? "demo-user";
      const persistedDeleted = readPersistedDeletedTemplateIds(targetUserId);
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
              email:
                fallbackUser?.email ||
                parsed.profile.email ||
                "demo@calgym.local",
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
          if (Array.isArray(parsed.customExercises)) {
            setCustomExercises(cachedCustom);
          }
          if (Array.isArray(parsed.foodLogs)) {
            setFoodLogs(mergeFoodLogsById([], parsed.foodLogs as FoodLogEntry[]));
          }
          if (Array.isArray(parsed.savedFoods)) {
            setSavedFoods(parsed.savedFoods);
          }
          const restoredDeletedTemplateIds = resolveRestoredDeletedTemplateIds(
            parsed,
            persistedDeleted
          );
          deletedTemplateIdsRef.current = restoredDeletedTemplateIds;
          setDeletedTemplateIds(restoredDeletedTemplateIds);
          if (restoredDeletedTemplateIds.length > 0) {
            writePersistedDeletedTemplateIds(
              restoredDeletedTemplateIds,
              targetUserId
            );
          }
          const deletedSet = new Set(restoredDeletedTemplateIds);
          const starterRemaining = DEFAULT_TEMPLATES.filter(
            (t) => !deletedSet.has(t.id)
          );
          if (Array.isArray(parsed.templates)) {
            const customOnly = (parsed.templates as WorkoutTemplateItem[]).filter(
              (t) => !STARTER_TEMPLATE_IDS.has(t.id) && !deletedSet.has(t.id)
            );
            setTemplates([...starterRemaining, ...customOnly]);
          } else {
            setTemplates(starterRemaining);
          }
          if (Array.isArray(parsed.workoutSessions)) {
            const cachedSessions = parsed.workoutSessions as WorkoutSessionEntry[];
            // In Supabase mode, keep cached server PR flags until baselinesRes arrives;
            // in Demo Mode all sessions are local so full PR recomputation is exact.
            setWorkoutSessions(
              fallbackUser
                ? cachedSessions.toSorted(compareSessionsNewestFirst)
                : recomputeAllSessionPRs(cachedSessions, [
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
      deletedTemplateIdsRef.current = persistedDeleted;
      setDeletedTemplateIds(persistedDeleted);
      const deletedSet = new Set(persistedDeleted);
      setTemplates(DEFAULT_TEMPLATES.filter((t) => !deletedSet.has(t.id)));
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
        hydrateFromLocalCache(userStorageKey, {
          id: user.id,
          email: user.email,
        });

        const initialEnd = shiftLocalDate(
          getLocalDateString(new Date(), DEFAULT_TIMEZONE),
          1
        );
        const initialStart = shiftLocalDate(
          initialEnd,
          -INITIAL_HISTORY_WINDOW_DAYS
        );
        const initialSessionSinceIso = new Date(
          Date.now() - (INITIAL_HISTORY_WINDOW_DAYS + 2) * 86_400_000
        ).toISOString();

        const [
          profileRes,
          customExRes,
          foodResult,
          savedFoodRes,
          tplRes,
          tplExRes,
          sessResult,
          metricsRes,
          baselinesRes,
        ] = await Promise.all([
          supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
          supabase.from("exercises").select("*").eq("is_custom", true),
          fetchPagedRows<Record<string, unknown>>({
            pageSize: 1000,
            maxPages: 10,
            fetchPage: (from, to) =>
              supabase
                .from("food_logs")
                .select("*")
                .gte("log_date", initialStart)
                .order("created_at", { ascending: true })
                .range(from, to),
          }),
          supabase
            .from("saved_foods")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(1000),
          supabase
            .from("workout_templates")
            .select("*")
            .order("created_at", { ascending: true }),
          supabase
            .from("workout_template_exercises")
            .select("*")
            .order("sort_order", { ascending: true }),
          fetchPagedRows<Omit<WorkoutSessionEntry, "sets">>({
            pageSize: 250,
            maxPages: 10,
            fetchPage: (from, to) =>
              supabase
                .from("workout_sessions")
                .select("*")
                .gte("started_at", initialSessionSinceIso)
                .order("started_at", { ascending: false })
                .range(from, to),
          }),
          supabase
            .from("body_metrics")
            .select("*")
            .gte("log_date", initialStart)
            .order("log_date", { ascending: true })
            .limit(1000),
          supabase.rpc("get_exercise_baselines", {
            p_before_started_at: initialSessionSinceIso,
          }),
        ]);

        if (!active || seq !== requestSeq) return;

        if (profileRes.error) {
          recordSupabaseError(profileRes.error, "Database sync warning");
          return;
        }

        if (!baselinesRes.error && baselinesRes.data) {
          const parsedBaselines = parseExerciseBaselines(baselinesRes.data);
          const {
            priorBest1RmByExercise,
            historicalLastByExercise: histLastMap,
          } = buildBaselineLookupMaps(parsedBaselines);
          priorBest1RmRef.current = priorBest1RmByExercise;
          setHistoricalLastByExercise(histLastMap);
        } else {
          priorBest1RmRef.current = new Map();
          setHistoricalLastByExercise(new Map());
        }

        loadedRangeKeysRef.current.clear();
        inFlightRangesRef.current.clear();
        setHistoryTruncated(foodResult.truncated || sessResult.truncated);

        const foodWindowOk = !foodResult.error && !foodResult.truncated;
        const fullWindowOk =
          foodWindowOk && !sessResult.error && !sessResult.truncated && !metricsRes.error;
        coveredFoodWindowRef.current = foodWindowOk
          ? { minStart: initialStart, maxEnd: initialEnd }
          : null;
        coveredWindowRef.current = fullWindowOk
          ? { minStart: initialStart, maxEnd: initialEnd }
          : null;

        const firstTableError =
          customExRes.error ||
          foodResult.error ||
          savedFoodRes.error ||
          tplRes.error ||
          tplExRes.error ||
          sessResult.error ||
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
        if (!foodResult.error) {
          setFoodLogs(mergeFoodLogsById([], normalizeFoodRows(foodResult.rows)));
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
          const tplExByTemplate = new Map<
            string,
            WorkoutTemplateItem["exercises"]
          >();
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
          const deletedSet = new Set([
            ...deletedTemplateIdsRef.current,
            ...readPersistedDeletedTemplateIds(user.id),
          ]);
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
        if (!sessResult.error) {
          const sessionIds = sessResult.rows.map((s) => s.id);
          const setsRes = await fetchSetsForSessions(supabase, sessionIds);
          if (setsRes.error) {
            recordSupabaseError(setsRes.error, "Partial database sync warning");
          } else {
            if (!active || seq !== requestSeq) return;
            const assembled = assembleWorkoutSessions(
              sessResult.rows,
              setsRes.setsBySession
            );
            setWorkoutSessions(
              recomputeAllSessionPRs(assembled, [
                ...SEED_EXERCISES,
                ...loadedCustomExercises,
              ])
            );
          }
        }
        if (metricsRes.data) {
          setBodyMetrics(
            mergeBodyMetricsByDate([], normalizeMetricRows(metricsRes.data))
          );
        }
        loadedUserId = user.id;
      } finally {
        if (seq === requestSeq) {
          inFlightUserId = null;
          if (active) setIsReady(true);
        }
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
          resetLocalState();
        }
      });
      unsubscribe = () => subscription.unsubscribe();
    }

    return () => {
      active = false;
      if (unsubscribe) unsubscribe();
    };
  }, [
    supabaseConfigured,
    recordSupabaseError,
    recomputeAllSessionPRs,
    resetLocalState,
  ]);

  // Persist state to per-user localStorage cache (only for active Demo session or verified UUID user).
  useEffect(() => {
    if (!isReady) return;
    if (supabaseConfigured) {
      if (!isValidUuid(profile.id)) return;
    } else if (
      typeof document === "undefined" ||
      !document.cookie.includes(`${DEMO_SESSION_COOKIE}=`)
    ) {
      return;
    }
    try {
      const storageKey = supabaseConfigured
        ? getStorageKeyForUser(profile.id)
        : STORAGE_KEY;
      const cachedFoodLogs = supabaseConfigured
        ? foodLogs.slice(-LOCAL_CACHE_MAX_FOOD_LOGS)
        : foodLogs;
      const cachedSessions = supabaseConfigured
        ? workoutSessions.slice(0, LOCAL_CACHE_MAX_SESSIONS)
        : workoutSessions;
      const cachedMetrics = supabaseConfigured
        ? bodyMetrics.slice(-LOCAL_CACHE_MAX_METRICS)
        : bodyMetrics;
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          profile,
          customExercises,
          foodLogs: cachedFoodLogs,
          savedFoods,
          templates,
          deletedTemplateIds,
          workoutSessions: cachedSessions,
          bodyMetrics: cachedMetrics,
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

  const handleDbMutationError = useCallback(
    (
      error: { code?: string; message?: string },
      action: string,
      rollback: () => void
    ) => {
      recordSupabaseError(error, action);
      if (!shouldKeepLocalOnError(error)) {
        rollback();
        throw new Error(error.message || action);
      }
    },
    [recordSupabaseError]
  );

  const updateProfile = useCallback(
    async (
      patch: Partial<UserProfile>
    ): Promise<{ ok: boolean; error?: string }> => {
      const prevProfile = profileRef.current;
      const nextProfile = { ...prevProfile, ...patch };
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      if (supabaseConfigured) {
        const { id: userId, email } = await resolveAuthenticatedUserId();
        if (!isValidUuid(userId)) {
          return { ok: false, error: "Sign in required to save preferences." };
        }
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
          if (!shouldKeepLocalOnError(error)) {
            if (profileRef.current === nextProfile) {
              profileRef.current = prevProfile;
              setProfile(prevProfile);
            }
            return {
              ok: false,
              error: error.message || "Could not save profile preferences.",
            };
          }
        }
      }
      return { ok: true };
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
      const nextLogs = mergeFoodLogsById(prevLogs, [newEntry]);
      foodLogsRef.current = nextLogs;
      setFoodLogs(nextLogs);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").insert(newEntry);
        if (error) {
          handleDbMutationError(error, "Failed to sync food log", () => {
            foodLogsRef.current = prevLogs;
            setFoodLogs(prevLogs);
          });
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, handleDbMutationError]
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
      const nextLogs = mergeFoodLogsById(prevLogs, created);
      foodLogsRef.current = nextLogs;
      setFoodLogs(nextLogs);
      if (supabaseConfigured && created.length > 0 && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").insert(created);
        if (error) {
          handleDbMutationError(error, "Failed to sync food logs", () => {
            foodLogsRef.current = prevLogs;
            setFoodLogs(prevLogs);
          });
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, handleDbMutationError]
  );

  const deleteFoodLog = useCallback(
    async (id: string) => {
      const prevLogs = foodLogsRef.current;
      const nextLogs = prevLogs.filter((item) => item.id !== id);
      foodLogsRef.current = nextLogs;
      setFoodLogs(nextLogs);
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("food_logs").delete().eq("id", id);
        if (error) {
          handleDbMutationError(error, "Failed to delete food log", () => {
            foodLogsRef.current = prevLogs;
            setFoodLogs(prevLogs);
          });
        }
      }
    },
    [supabaseConfigured, handleDbMutationError]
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
      const nextSaved = [created, ...prevSaved];
      savedFoodsRef.current = nextSaved;
      setSavedFoods(nextSaved);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("saved_foods").insert(created);
        if (error) {
          handleDbMutationError(error, "Failed to sync saved food", () => {
            savedFoodsRef.current = prevSaved;
            setSavedFoods(prevSaved);
          });
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, handleDbMutationError]
  );

  const deleteSavedFood = useCallback(
    async (id: string) => {
      const prevSaved = savedFoodsRef.current;
      const nextSaved = prevSaved.filter((f) => f.id !== id);
      savedFoodsRef.current = nextSaved;
      setSavedFoods(nextSaved);
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("saved_foods").delete().eq("id", id);
        if (error) {
          handleDbMutationError(error, "Failed to delete saved food", () => {
            savedFoodsRef.current = prevSaved;
            setSavedFoods(prevSaved);
          });
        }
      }
    },
    [supabaseConfigured, handleDbMutationError]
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
        name: input.name.trim().slice(0, 120),
        muscle_group: input.muscle_group,
        equipment: input.equipment.trim().slice(0, 60),
        tracking_type: input.tracking_type,
        image_url: null,
        is_custom: true,
      };
      const prevCustom = customExercisesRef.current;
      const nextCustom = [...prevCustom, created];
      customExercisesRef.current = nextCustom;
      setCustomExercises(nextCustom);
      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.from("exercises").insert(created);
        if (error) {
          handleDbMutationError(error, "Failed to sync custom exercise", () => {
            customExercisesRef.current = prevCustom;
            setCustomExercises(prevCustom);
          });
        }
      }
      return created;
    },
    [supabaseConfigured, resolveAuthenticatedUserId, handleDbMutationError]
  );

  const deleteCustomExercise = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      const usedInSessions = workoutSessionsRef.current.some((sess) =>
        sess.sets.some((st) => st.exercise_id === id)
      );
      const usedInTemplates = templatesRef.current.some((tpl) =>
        tpl.exercises.some((te) => te.exercise_id === id)
      );
      const usedHistorically = historicalLastByExercise.has(id);
      if (usedInSessions || usedInTemplates || usedHistorically) {
        return {
          ok: false,
          error:
            "Cannot delete this custom exercise because existing workouts or routine templates still use it.",
        };
      }

      const prevCustom = customExercisesRef.current;
      const nextCustom = prevCustom.filter((ex) => ex.id !== id);
      customExercisesRef.current = nextCustom;
      setCustomExercises(nextCustom);
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("exercises")
          .delete()
          .eq("id", id)
          .eq("is_custom", true);
        if (error) {
          if (error.code !== "23503") {
            recordSupabaseError(error, "Failed to delete custom exercise");
          }
          if (!shouldKeepLocalOnError(error)) {
            customExercisesRef.current = prevCustom;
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
    [supabaseConfigured, recordSupabaseError, historicalLastByExercise]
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
        name: input.name.trim().slice(0, 120),
        created_at: now,
        exercises: input.exercises.slice(0, 30).map((ex, idx) => ({
          id: makeId(),
          exercise_id: ex.exercise_id,
          sort_order: idx,
          target_sets: ex.target_sets,
          target_reps: ex.target_reps,
          rest_sec: ex.rest_sec,
        })),
      };

      const prevTemplates = templatesRef.current;
      const nextTemplates = [...prevTemplates, created];
      templatesRef.current = nextTemplates;
      setTemplates(nextTemplates);

      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error: tplErr } = await supabase.from("workout_templates").insert({
          id: created.id,
          user_id: created.user_id,
          name: created.name,
          created_at: created.created_at,
        });
        if (tplErr) {
          handleDbMutationError(tplErr, "Failed to sync workout template", () => {
            templatesRef.current = prevTemplates;
            setTemplates(prevTemplates);
          });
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
              templatesRef.current = prevTemplates;
              setTemplates(prevTemplates);
              void supabase
                .from("workout_templates")
                .delete()
                .eq("id", created.id);
              throw new Error(
                tplExErr.message || "Could not save routine exercises to database."
              );
            }
          }
        }
      }
    },
    [
      supabaseConfigured,
      resolveAuthenticatedUserId,
      recordSupabaseError,
      handleDbMutationError,
    ]
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      const userId = profileRef.current.id;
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
      writePersistedDeletedTemplateIds(nextDeletedIds, userId);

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
          handleDbMutationError(error, "Failed to delete workout template", () => {
            templatesRef.current = prevTemplates;
            deletedTemplateIdsRef.current = prevDeletedIds;
            setTemplates(prevTemplates);
            setDeletedTemplateIds(prevDeletedIds);
            writePersistedDeletedTemplateIds(prevDeletedIds, userId);
          });
        }
      }
    },
    [supabaseConfigured, handleDbMutationError]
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
      let maxExistingSetMs = fallbackBaseMs - 1;
      for (const s of input.sets) {
        if (s.created_at) {
          const parsedMs = Date.parse(s.created_at);
          if (Number.isFinite(parsedMs) && parsedMs > maxExistingSetMs) {
            maxExistingSetMs = parsedMs;
          }
        }
      }

      const dbTemplateId =
        input.template_id &&
        isValidUuid(input.template_id) &&
        !STARTER_TEMPLATE_IDS.has(input.template_id)
          ? input.template_id
          : null;

      let nextNewSetOffset = 1;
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
            s.created_at ??
            new Date(maxExistingSetMs + nextNewSetOffset++).toISOString(),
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

      workoutSessionsRef.current = recomputed;
      setWorkoutSessions(recomputed);

      if (supabaseConfigured && isValidUuid(userId)) {
        const supabase = createSupabaseBrowserClient();
        const { error: rpcErr } = await supabase.rpc(
          "save_workout_session_atomic",
          buildWorkoutSessionRpcPayload(savedResult)
        );

        if (!rpcErr) {
          return savedResult;
        }

        if (!isMissingRpcError(rpcErr)) {
          recordSupabaseError(rpcErr, "Failed to sync workout session");
          if (!shouldKeepLocalOnError(rpcErr)) {
            workoutSessionsRef.current = prevSessions;
            setWorkoutSessions(prevSessions);
            throw new Error(
              rpcErr.message || "Could not save workout session to server."
            );
          }
          return savedResult;
        }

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
          handleDbMutationError(sessErr, "Failed to sync workout session", () => {
            workoutSessionsRef.current = prevSessions;
            setWorkoutSessions(prevSessions);
          });
          return savedResult;
        }

        if (savedResult.sets.length > 0) {
          const { error: setsErr } = await supabase
            .from("workout_sets")
            .upsert(savedResult.sets, { onConflict: "id" });
          if (setsErr) {
            recordSupabaseError(setsErr, "Failed to sync workout sets");
            if (!shouldKeepLocalOnError(setsErr)) {
              workoutSessionsRef.current = prevSessions;
              setWorkoutSessions(prevSessions);
              if (!previousSession) {
                void supabase
                  .from("workout_sessions")
                  .delete()
                  .eq("id", savedResult.id);
              }
              throw new Error(
                setsErr.message || "Could not save workout sets to server."
              );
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
              recordSupabaseError(
                delErr,
                "Failed to remove deleted workout sets"
              );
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
      handleDbMutationError,
    ]
  );

  const deleteWorkoutSession = useCallback(
    async (id: string) => {
      const prevSessions = workoutSessionsRef.current;
      const allExercises = [...SEED_EXERCISES, ...customExercisesRef.current];
      const nextSessions = recomputeAllSessionPRs(
        prevSessions.filter((s) => s.id !== id),
        allExercises
      );
      workoutSessionsRef.current = nextSessions;
      setWorkoutSessions(nextSessions);
      if (supabaseConfigured && isValidUuid(id)) {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase
          .from("workout_sessions")
          .delete()
          .eq("id", id);
        if (error) {
          handleDbMutationError(error, "Failed to delete workout session", () => {
            workoutSessionsRef.current = prevSessions;
            setWorkoutSessions(prevSessions);
          });
          return;
        }

        const activeUserId = profileRef.current.id;
        if (isValidUuid(activeUserId)) {
          const { error: prSyncErr } = await supabase.rpc(
            "sync_workout_pr_flags",
            {
              p_user_id: activeUserId,
            }
          );
          if (prSyncErr && !isMissingRpcError(prSyncErr)) {
            recordSupabaseError(prSyncErr, "Failed to sync updated PR flags");
          }
        }
      }
    },
    [
      recomputeAllSessionPRs,
      supabaseConfigured,
      recordSupabaseError,
      handleDbMutationError,
    ]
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
      const nextMetrics = mergeBodyMetricsByDate(prevMetrics, [entry]);
      bodyMetricsRef.current = nextMetrics;
      setBodyMetrics(nextMetrics);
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
          handleDbMutationError(writeErr, "Failed to sync body metric", () => {
            bodyMetricsRef.current = prevMetrics;
            setBodyMetrics(prevMetrics);
          });
        }
      }
    },
    [supabaseConfigured, resolveAuthenticatedUserId, handleDbMutationError]
  );

  const loadHistoryRange = useCallback(
    async (startDate: string, endDate: string, scope: HistoryScope = "all") => {
      if (!supabaseConfigured) return;
      const userId = profileRef.current.id;
      if (!isValidUuid(userId)) return;

      const rawStart = startDate <= endDate ? startDate : endDate;
      const rawEnd = startDate <= endDate ? endDate : startDate;

      const covered =
        scope === "calories"
          ? coveredFoodWindowRef.current ?? coveredWindowRef.current
          : coveredWindowRef.current;

      if (
        covered &&
        rawStart >= covered.minStart &&
        rawEnd <= covered.maxEnd
      ) {
        return;
      }

      // When extending older history backwards, bridge seamlessly to the
      // previously loaded window so workout PRs and food windows stay contiguous.
      const normStart = rawStart;
      const normEnd =
        covered && rawEnd < covered.minStart ? covered.minStart : rawEnd;

      const rangeKey = `${userId}:${scope}:${normStart}:${normEnd}`;
      if (
        loadedRangeKeysRef.current.has(rangeKey) ||
        inFlightRangesRef.current.has(rangeKey)
      ) {
        return;
      }

      inFlightRangesRef.current.add(rangeKey);
      try {
        const supabase = createSupabaseBrowserClient();
        const allExercises = [
          ...SEED_EXERCISES,
          ...customExercisesRef.current,
        ];
        const result = await fetchHistoryRangeData({
          supabase,
          normStart,
          normEnd,
          scope,
          existingSessions: workoutSessionsRef.current,
          allExercises,
          currentPriorBest1Rm: priorBest1RmRef.current,
        });

        if (result.error) {
          recordSupabaseError(
            result.error,
            result.errorAction ?? "Failed to load history range"
          );
          return;
        }

        setHistoryTruncated(result.truncated);

        if (result.foods && result.foods.length > 0) {
          setFoodLogs((prev) => mergeFoodLogsById(prev, result.foods!));
        }

        if (scope === "calories") {
          if (!result.truncated && coveredFoodWindowRef.current) {
            const cur = coveredFoodWindowRef.current;
            if (normEnd >= cur.minStart && normStart <= cur.maxEnd) {
              coveredFoodWindowRef.current = {
                minStart: normStart < cur.minStart ? normStart : cur.minStart,
                maxEnd: normEnd > cur.maxEnd ? normEnd : cur.maxEnd,
              };
            }
          }
          loadedRangeKeysRef.current.add(rangeKey);
          return;
        }

        if (result.nextPriorBest1Rm) {
          priorBest1RmRef.current = result.nextPriorBest1Rm;
        }
        if (result.nextHistoricalLast) {
          setHistoricalLastByExercise((prev) => {
            const next = new Map(prev);
            for (const [k, v] of result.nextHistoricalLast!.entries()) {
              if (!next.has(k)) next.set(k, v);
            }
            return next;
          });
        }
        if (result.sessions) {
          workoutSessionsRef.current = result.sessions;
          setWorkoutSessions(result.sessions);
        }
        if (result.metrics && result.metrics.length > 0) {
          setBodyMetrics((prev) =>
            mergeBodyMetricsByDate(prev, result.metrics!)
          );
        }

        if (!result.truncated) {
          const cur = coveredWindowRef.current;
          coveredWindowRef.current = cur
            ? {
                minStart: normStart < cur.minStart ? normStart : cur.minStart,
                maxEnd: normEnd > cur.maxEnd ? normEnd : cur.maxEnd,
              }
            : { minStart: normStart, maxEnd: normEnd };
          const fCur = coveredFoodWindowRef.current;
          coveredFoodWindowRef.current = fCur
            ? {
                minStart: normStart < fCur.minStart ? normStart : fCur.minStart,
                maxEnd: normEnd > fCur.maxEnd ? normEnd : fCur.maxEnd,
              }
            : { minStart: normStart, maxEnd: normEnd };
        }
        loadedRangeKeysRef.current.add(rangeKey);
      } catch (err) {
        recordSupabaseError(
          { message: err instanceof Error ? err.message : "Network error" },
          "Failed to load history range"
        );
      } finally {
        inFlightRangesRef.current.delete(rangeKey);
      }
    },
    [supabaseConfigured, recordSupabaseError]
  );

  const clearLocalUserCaches = useCallback(
    (activeUserId: string) => {
      if (typeof window !== "undefined") {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
          window.localStorage.removeItem(getStorageKeyForUser(activeUserId));
          window.localStorage.removeItem(
            `calgym_active_workout_v1_${activeUserId}`
          );
          window.localStorage.removeItem("calgym_active_workout_v1_demo-user");
          window.localStorage.removeItem(
            getDeletedTemplatesKeyForUser(activeUserId)
          );
          window.localStorage.removeItem(getDeletedTemplatesKeyForUser(null));
        } catch {
          // Storage blocked
        }
      }
      if (!supabaseConfigured && typeof document !== "undefined") {
        document.cookie =
          "calgym_demo_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
      }
    },
    [supabaseConfigured]
  );

  const signOutUser = useCallback(async () => {
    const activeUserId = profileRef.current.id;
    clearLocalUserCaches(activeUserId);
    resetLocalState();
    if (supabaseConfigured) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    }
    router.replace("/login");
    router.refresh();
  }, [supabaseConfigured, clearLocalUserCaches, resetLocalState, router]);

  const deleteAccount = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    const activeUserId = profileRef.current.id;
    try {
      const res = await fetch("/api/account", { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        return {
          ok: false,
          error:
            body.error?.message ??
            "Could not permanently delete account right now.",
        };
      }
    } catch {
      return {
        ok: false,
        error: "Network error while deleting account. Please try again.",
      };
    }

    clearLocalUserCaches(activeUserId);
    resetLocalState();
    if (supabaseConfigured) {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut().catch(() => {});
    }
    router.replace("/login");
    router.refresh();
    return { ok: true };
  }, [supabaseConfigured, clearLocalUserCaches, resetLocalState, router]);

  const value = useMemo<CalGymContextValue>(
    () => ({
      isReady,
      isDemoMode: !supabaseConfigured,
      dbSyncWarning,
      dismissDbSyncWarning,
      historyTruncated,
      profile,
      exercises,
      foodLogs,
      savedFoods,
      templates,
      workoutSessions,
      bodyMetrics,
      historicalLastByExercise,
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
      loadHistoryRange,
      signOutUser,
      deleteAccount,
    }),
    [
      isReady,
      supabaseConfigured,
      dbSyncWarning,
      dismissDbSyncWarning,
      historyTruncated,
      profile,
      exercises,
      foodLogs,
      savedFoods,
      templates,
      workoutSessions,
      bodyMetrics,
      historicalLastByExercise,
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
      loadHistoryRange,
      signOutUser,
      deleteAccount,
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
