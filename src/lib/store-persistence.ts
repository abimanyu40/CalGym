import { DEFAULT_TIMEZONE } from "@/lib/dates";
import type { WeightUnit } from "@/lib/units";

type ThemePreference = "light" | "dark" | "system";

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

export const INITIAL_HISTORY_WINDOW_DAYS = 90;
export const LOCAL_CACHE_MAX_FOOD_LOGS = 300;
export const LOCAL_CACHE_MAX_SESSIONS = 100;
export const LOCAL_CACHE_MAX_METRICS = 180;

export const STORAGE_KEY = "calgym_v1_state";
const DELETED_TEMPLATES_STORAGE_PREFIX = "calgym_deleted_template_ids_v1";

export const STARTER_TEMPLATE_IDS = new Set([
  "20000000-0000-4000-8000-000000000001",
  "20000000-0000-4000-8000-000000000002",
  "20000000-0000-4000-8000-000000000003",
]);

export const DEFAULT_TEMPLATES: WorkoutTemplateItem[] = [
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

export function createDefaultProfile(): UserProfile {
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

export function getStorageKeyForUser(userId: string | null | undefined): string {
  if (!userId || userId === "demo-user") return STORAGE_KEY;
  return `${STORAGE_KEY}_${userId}`;
}

export function getDeletedTemplatesKeyForUser(
  userId: string | null | undefined
): string {
  if (!userId || userId === "demo-user") {
    return DELETED_TEMPLATES_STORAGE_PREFIX;
  }
  return `${DELETED_TEMPLATES_STORAGE_PREFIX}_${userId}`;
}

export function resolveRestoredDeletedTemplateIds(
  parsed:
    | { deletedTemplateIds?: unknown; templates?: unknown }
    | null
    | undefined,
  persistedIds?: unknown
): string[] {
  const result = new Set<string>();

  if (Array.isArray(parsed?.deletedTemplateIds)) {
    for (const id of parsed.deletedTemplateIds) {
      if (typeof id === "string" && id.length > 0) {
        result.add(id);
      }
    }
  }

  if (Array.isArray(persistedIds)) {
    for (const id of persistedIds) {
      if (typeof id === "string" && id.length > 0) {
        result.add(id);
      }
    }
  }

  if (Array.isArray(parsed?.templates)) {
    for (const starterId of STARTER_TEMPLATE_IDS) {
      const stillPresent = parsed.templates.some(
        (t) =>
          Boolean(t) &&
          typeof t === "object" &&
          "id" in t &&
          (t as { id?: unknown }).id === starterId
      );
      if (!stillPresent) {
        result.add(starterId);
      }
    }
  }

  return Array.from(result);
}

export function readPersistedDeletedTemplateIds(userId?: string | null): string[] {
  if (typeof window === "undefined") return [];
  const merged = new Set<string>();
  const scopedKey = getDeletedTemplatesKeyForUser(userId);
  try {
    const rawIds = window.localStorage.getItem(scopedKey);
    if (rawIds) {
      const parsedIds = JSON.parse(rawIds);
      if (Array.isArray(parsedIds)) {
        for (const id of parsedIds) {
          if (typeof id === "string" && id.length > 0) {
            merged.add(id);
          }
        }
      }
    }
  } catch {
    // Ignore malformed localStorage
  }
  try {
    const rawCache = window.localStorage.getItem(getStorageKeyForUser(userId));
    if (rawCache) {
      const parsedCache = JSON.parse(rawCache) as {
        deletedTemplateIds?: unknown;
        templates?: unknown;
      };
      for (const id of resolveRestoredDeletedTemplateIds(parsedCache)) {
        merged.add(id);
      }
    }
  } catch {
    // Ignore malformed localStorage
  }
  return Array.from(merged);
}

export function writePersistedDeletedTemplateIds(
  ids: string[],
  userId?: string | null
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getDeletedTemplatesKeyForUser(userId),
      JSON.stringify(ids)
    );
  } catch {
    // Storage quota full
  }
}
