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
import { useCalGym } from "@/lib/store";

export interface DraftSetRow {
  id: string;
  exercise_id: string;
  set_number: number;
  original_weight_kg: number | null;
  original_weight_display: string;
  weight_input: string;
  reps_input: string;
  duration_input: string;
  original_distance_km: number | null;
  original_distance_display: string;
  distance_input: string;
  completed: boolean;
  rest_sec: number;
}

export interface DraftExerciseBlock {
  exercise_id: string;
  rest_sec: number;
  sets: DraftSetRow[];
}

interface PersistedWorkout {
  active: boolean;
  editingSessionId: string | null;
  activeTemplateId: string | null;
  workoutName: string;
  workoutStartedAt: string;
  workoutNotes: string;
  blocks: DraftExerciseBlock[];
  // Rest timer is stored as an absolute end time so it stays correct while
  // the tab is throttled, backgrounded, or closed.
  restEndsAt: number | null;
  restPausedSec: number;
}

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

interface ActiveWorkoutContextValue {
  hydrated: boolean;
  active: boolean;
  editingSessionId: string | null;
  activeTemplateId: string | null;
  workoutName: string;
  workoutStartedAt: string;
  workoutNotes: string;
  blocks: DraftExerciseBlock[];
  setEditingSessionId: SetState<string | null>;
  setActiveTemplateId: SetState<string | null>;
  setWorkoutName: SetState<string>;
  setWorkoutStartedAt: SetState<string>;
  setWorkoutNotes: SetState<string>;
  setBlocks: SetState<DraftExerciseBlock[]>;
  /** Marks the workout active. Pass a start time to keep an existing one (edit mode). */
  startWorkout: (init?: Partial<Omit<PersistedWorkout, "active">>) => void;
  /** Clears the draft and stops all timers (used by Save and Discard). */
  endWorkout: () => void;
  elapsedSec: number;
  restRemainingSec: number;
  restRunning: boolean;
  startRest: (seconds: number) => void;
  toggleRest: () => void;
  adjustRest: (deltaSec: number) => void;
  resetRest: () => void;
}

const EMPTY: PersistedWorkout = {
  active: false,
  editingSessionId: null,
  activeTemplateId: null,
  workoutName: "Workout Session",
  workoutStartedAt: "",
  workoutNotes: "",
  blocks: [],
  restEndsAt: null,
  restPausedSec: 0,
};

const ActiveWorkoutContext = createContext<ActiveWorkoutContextValue | null>(
  null
);

function storageKey(userId: string): string {
  return `calgym_active_workout_v1_${userId}`;
}

function resolveUpdate<T>(action: React.SetStateAction<T>, prev: T): T {
  return typeof action === "function"
    ? (action as (p: T) => T)(prev)
    : action;
}

async function notifyRestDone(): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  if (document.visibilityState === "visible") return;
  const title = "Rest finished";
  const options: NotificationOptions = {
    body: "Time for your next set.",
    icon: "/icons/icon-192x192.png",
    tag: "calgym-rest",
  };
  try {
    // Android Chrome only allows notifications through a service worker.
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
    } else {
      new Notification(title, options);
    }
  } catch {
    // Notifications are best-effort.
  }
}

export function ActiveWorkoutProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isReady, profile } = useCalGym();
  const userId = profile.id;

  const [state, setState] = useState<PersistedWorkout>(EMPTY);
  const [hydrated, setHydrated] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hydratedKeyRef = useRef<string | null>(null);

  // Restore the draft for the signed-in user once the store is ready.
  useEffect(() => {
    if (!isReady || !userId) return;
    const key = storageKey(userId);
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;
    try {
      const raw = window.localStorage.getItem(key);
      const parsed = raw ? (JSON.parse(raw) as Partial<PersistedWorkout>) : null;
      setState(
        parsed && Array.isArray(parsed.blocks)
          ? { ...EMPTY, ...parsed }
          : EMPTY
      );
    } catch {
      setState(EMPTY);
    }
    setHydrated(true);
  }, [isReady, userId]);

  useEffect(() => {
    if (!hydrated || !userId) return;
    const key = storageKey(userId);
    try {
      if (state.active || state.restEndsAt || state.restPausedSec > 0) {
        window.localStorage.setItem(key, JSON.stringify(state));
      } else {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Storage full or blocked: the workout still works in memory.
    }
  }, [state, hydrated, userId]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const restRunning = state.restEndsAt !== null;
  const restRemainingSec = restRunning
    ? Math.max(0, Math.ceil(((state.restEndsAt as number) - now) / 1000))
    : state.restPausedSec;

  // One shared clock drives the elapsed time and the rest countdown.
  const needsClock = state.active || restRunning;
  useEffect(() => {
    if (!needsClock) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    const onVisible = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [needsClock]);

  // Rest finished: play the chime and notify if the app is in the background.
  useEffect(() => {
    if (!restRunning || (state.restEndsAt as number) > now) return;
    setState((prev) => ({ ...prev, restEndsAt: null, restPausedSec: 0 }));
    try {
      const el = audioRef.current;
      if (el) {
        el.currentTime = 0;
        void el.play().catch(() => {});
      }
    } catch {
      // Audio is best-effort.
    }
    void notifyRestDone();
  }, [restRunning, state.restEndsAt, now]);

  const makeSetter = useCallback(
    <K extends keyof PersistedWorkout>(key: K): SetState<PersistedWorkout[K]> =>
      (action) =>
        setState((prev) => ({
          ...prev,
          [key]: resolveUpdate(action, prev[key]),
        })),
    []
  );

  const setters = useMemo(
    () => ({
      setEditingSessionId: makeSetter("editingSessionId"),
      setActiveTemplateId: makeSetter("activeTemplateId"),
      setWorkoutName: makeSetter("workoutName"),
      setWorkoutStartedAt: makeSetter("workoutStartedAt"),
      setWorkoutNotes: makeSetter("workoutNotes"),
      setBlocks: makeSetter("blocks"),
    }),
    [makeSetter]
  );

  const startWorkout = useCallback(
    (init?: Partial<Omit<PersistedWorkout, "active">>) => {
      setState((prev) => ({
        ...EMPTY,
        restEndsAt: prev.restEndsAt,
        restPausedSec: prev.restPausedSec,
        workoutStartedAt: new Date().toISOString(),
        ...init,
        active: true,
      }));
      setNow(Date.now());
    },
    []
  );

  const endWorkout = useCallback(() => setState(EMPTY), []);

  const ensureAudio = () => {
    // Created inside a tap so mobile browsers allow playback later.
    if (!audioRef.current && typeof Audio !== "undefined") {
      audioRef.current = new Audio("/sounds/rest-done.mp3");
      audioRef.current.preload = "auto";
    }
  };

  const startRest = useCallback((seconds: number) => {
    ensureAudio();
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      void Notification.requestPermission().catch(() => {});
    }
    const t = Date.now();
    setNow(t);
    setState((prev) => ({
      ...prev,
      restEndsAt: t + seconds * 1000,
      restPausedSec: 0,
    }));
  }, []);

  const toggleRest = useCallback(() => {
    ensureAudio();
    const t = Date.now();
    setNow(t);
    setState((prev) =>
      prev.restEndsAt !== null
        ? {
            ...prev,
            restEndsAt: null,
            restPausedSec: Math.max(0, Math.ceil((prev.restEndsAt - t) / 1000)),
          }
        : prev.restPausedSec > 0
          ? { ...prev, restEndsAt: t + prev.restPausedSec * 1000, restPausedSec: 0 }
          : prev
    );
  }, []);

  const adjustRest = useCallback((deltaSec: number) => {
    setState((prev) => {
      if (prev.restEndsAt !== null) {
        return {
          ...prev,
          restEndsAt: Math.max(Date.now(), prev.restEndsAt + deltaSec * 1000),
        };
      }
      return { ...prev, restPausedSec: Math.max(0, prev.restPausedSec + deltaSec) };
    });
  }, []);

  const resetRest = useCallback(() => {
    setState((prev) => ({ ...prev, restEndsAt: null, restPausedSec: 0 }));
  }, []);

  const elapsedSec =
    state.active && state.workoutStartedAt
      ? Math.max(
          0,
          Math.floor((now - new Date(state.workoutStartedAt).getTime()) / 1000)
        )
      : 0;

  const value: ActiveWorkoutContextValue = {
    hydrated,
    active: state.active,
    editingSessionId: state.editingSessionId,
    activeTemplateId: state.activeTemplateId,
    workoutName: state.workoutName,
    workoutStartedAt: state.workoutStartedAt,
    workoutNotes: state.workoutNotes,
    blocks: state.blocks,
    ...setters,
    startWorkout,
    endWorkout,
    elapsedSec,
    restRemainingSec,
    restRunning,
    startRest,
    toggleRest,
    adjustRest,
    resetRest,
  };

  return (
    <ActiveWorkoutContext.Provider value={value}>
      {children}
    </ActiveWorkoutContext.Provider>
  );
}

export function useActiveWorkout(): ActiveWorkoutContextValue {
  const ctx = useContext(ActiveWorkoutContext);
  if (!ctx) {
    throw new Error("useActiveWorkout must be used inside ActiveWorkoutProvider");
  }
  return ctx;
}

export function formatClock(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
