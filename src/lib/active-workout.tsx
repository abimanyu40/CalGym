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
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
  resolveCanonicalDistanceKm,
  resolveCanonicalWeightKg,
  type WeightUnit,
} from "@/lib/units";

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
  created_at?: string;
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
  draftUnit?: WeightUnit;
  workoutName: string;
  workoutStartedAt: string;
  // Frozen/editable logged duration in seconds when editing a completed session.
  editedDurationSec: number | null;
  workoutNotes: string;
  blocks: DraftExerciseBlock[];
  // Rest timer uses an absolute end timestamp so it stays exact across
  // tab switches, throttling, and closing/reopening the app.
  restEndsAt: number | null;
  restPausedSec: number;
  restDurationSec: number;
}

type SetState<T> = React.Dispatch<React.SetStateAction<T>>;

interface ActiveWorkoutContextValue {
  hydrated: boolean;
  active: boolean;
  editingSessionId: string | null;
  activeTemplateId: string | null;
  workoutName: string;
  workoutStartedAt: string;
  editedDurationSec: number | null;
  workoutNotes: string;
  blocks: DraftExerciseBlock[];
  setEditingSessionId: SetState<string | null>;
  setActiveTemplateId: SetState<string | null>;
  setWorkoutName: SetState<string>;
  setWorkoutStartedAt: SetState<string>;
  setEditedDurationSec: SetState<number | null>;
  setWorkoutNotes: SetState<string>;
  setBlocks: SetState<DraftExerciseBlock[]>;
  /** Marks the workout active. Pass a start time to keep an existing one (edit mode). */
  startWorkout: (init?: Partial<Omit<PersistedWorkout, "active">>) => void;
  /** Clears the draft and stops all timers (used by Save and Discard). */
  endWorkout: () => void;
  restRunning: boolean;
  restHasRemaining: boolean;
  startRest: (seconds: number) => void;
  toggleRest: () => void;
  adjustRest: (deltaSec: number) => void;
  resetRest: () => void;
}

interface ActiveWorkoutClockValue {
  elapsedSec: number;
  restRemainingSec: number;
}

const ONGOING_NOTIFICATION_TAG = "calgym-workout-active";
const REST_DONE_NOTIFICATION_TAG = "calgym-rest";
const NOTIFICATION_ICON = "/icons/icon-192x192.png";

const EMPTY: PersistedWorkout = {
  active: false,
  editingSessionId: null,
  activeTemplateId: null,
  workoutName: "Workout Session",
  workoutStartedAt: "",
  editedDurationSec: null,
  workoutNotes: "",
  blocks: [],
  restEndsAt: null,
  restPausedSec: 0,
  restDurationSec: 0,
};

const ActiveWorkoutContext = createContext<ActiveWorkoutContextValue | null>(
  null
);
const ActiveWorkoutClockContext = createContext<ActiveWorkoutClockValue | null>(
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

export function buildActiveWorkoutNotification(params: {
  workoutName: string;
  elapsedSec: number;
  restRemainingSec: number;
  restRunning: boolean;
}): { title: string; body: string } {
  const title = params.workoutName.trim() || "Active Workout";
  const durationLabel = `Duration: ${formatClock(params.elapsedSec)}`;
  let restLabel = "Rest: Ready";
  if (params.restRunning && params.restRemainingSec > 0) {
    restLabel = `Rest: ${formatClock(params.restRemainingSec)}`;
  } else if (params.restRemainingSec > 0) {
    restLabel = `Rest: ${formatClock(params.restRemainingSec)} (Paused)`;
  }
  return {
    title,
    body: `${durationLabel} | ${restLabel}`,
  };
}

export function buildRestDoneNotification(params: {
  workoutActive: boolean;
  workoutName: string;
  elapsedSec: number;
  restDurationSec: number;
}): { title: string; body: string } {
  const workoutLabel = params.workoutName.trim() || "Workout";
  const title = params.workoutActive
    ? `Rest finished (${workoutLabel})`
    : "Rest finished";
  const restPart =
    params.restDurationSec > 0
      ? `Rest: ${formatClock(params.restDurationSec)} done`
      : "Rest done";
  const body = params.workoutActive
    ? `Duration: ${formatClock(params.elapsedSec)} | ${restPart}. Time for your next set.`
    : `${restPart}. Time for your next set.`;
  return { title, body };
}

function requestNotificationPermission(): void {
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "default"
  ) {
    return;
  }
  void Notification.requestPermission().catch(() => {});
}

type AppNotificationOptions = NotificationOptions & {
  renotify?: boolean;
  vibrate?: number[];
};

async function showAppNotification(
  title: string,
  options: AppNotificationOptions
): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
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

async function closeOngoingWorkoutNotification(): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const list = await reg?.getNotifications({ tag: ONGOING_NOTIFICATION_TAG });
    list?.forEach((n) => n.close());
  } catch {
    // Best-effort cleanup.
  }
}

export function ActiveWorkoutProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isReady, profile } = useCalGym();
  const userId = profile.id;
  const activeKey = isReady && userId ? storageKey(userId) : null;

  const [state, setState] = useState<PersistedWorkout>(EMPTY);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const hydrated = Boolean(activeKey && hydratedKey === activeKey);
  const [now, setNow] = useState(() => Date.now());
  const [isHidden, setIsHidden] = useState(
    () => typeof document !== "undefined" && document.visibilityState !== "visible"
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioFetchStartedRef = useRef(false);
  const keepaliveNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const scheduledNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const scheduledEndsAtRef = useRef<number | null>(null);
  const hydratedKeyRef = useRef<string | null>(null);
  const dismissedOngoingRef = useRef(false);
  const weightUnitRef = useRef<WeightUnit>(profile.weight_unit);
  weightUnitRef.current = profile.weight_unit;

  // Restore the draft for the signed-in user once the store is ready.
  useEffect(() => {
    if (!activeKey) {
      hydratedKeyRef.current = null;
      setHydratedKey(null);
      setState(EMPTY);
      return;
    }
    if (hydratedKeyRef.current === activeKey) return;
    hydratedKeyRef.current = activeKey;
    try {
      const raw = window.localStorage.getItem(activeKey);
      const parsed = raw ? (JSON.parse(raw) as Partial<PersistedWorkout>) : null;
      setState(
        parsed && Array.isArray(parsed.blocks)
          ? {
              ...EMPTY,
              ...parsed,
              draftUnit: parsed.draftUnit ?? weightUnitRef.current,
            }
          : EMPTY
      );
    } catch {
      setState(EMPTY);
    }
    setHydratedKey(activeKey);
  }, [activeKey]);

  // Convert open workout draft inputs whenever the user switches kg <-> lbs.
  useEffect(() => {
    if (!hydrated) return;
    const nextUnit = profile.weight_unit;
    setState((prev) => {
      if (prev.draftUnit === nextUnit) return prev;
      if (!prev.active || !prev.draftUnit || prev.blocks.length === 0) {
        return { ...prev, draftUnit: nextUnit };
      }
      return {
        ...prev,
        blocks: convertDraftBlocksUnit(prev.blocks, prev.draftUnit, nextUnit),
        draftUnit: nextUnit,
      };
    });
  }, [hydrated, profile.weight_unit]);

  useEffect(() => {
    if (!hydrated || !activeKey) return;
    try {
      if (state.active || state.restEndsAt || state.restPausedSec > 0) {
        window.localStorage.setItem(activeKey, JSON.stringify(state));
      } else {
        window.localStorage.removeItem(activeKey);
      }
    } catch {
      // Storage full or blocked: the workout still works in memory.
    }
  }, [state, hydrated, activeKey]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "WORKOUT_NOTIFICATION_DISMISSED") {
        dismissedOngoingRef.current = true;
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
    };
  }, []);

  const restRunning = state.restEndsAt !== null;
  const restRemainingSec = restRunning
    ? Math.max(0, Math.ceil(((state.restEndsAt as number) - now) / 1000))
    : Math.max(0, state.restPausedSec);
  const restHasRemaining = restRunning || state.restPausedSec > 0;

  const isLiveWorkout = state.active && state.editingSessionId === null;
  const startedMs = state.workoutStartedAt
    ? Date.parse(state.workoutStartedAt)
    : NaN;
  const elapsedSec = !state.active
    ? 0
    : state.editingSessionId !== null
      ? Math.max(0, state.editedDurationSec ?? 0)
      : Number.isFinite(startedMs)
        ? Math.max(0, Math.floor((now - startedMs) / 1000))
        : 0;

  // One shared clock drives the live elapsed timer and the rest countdown.
  const needsClock = isLiveWorkout || restRunning;
  useEffect(() => {
    const syncVisibility = () => {
      const hidden = document.visibilityState !== "visible";
      setIsHidden(hidden);
      setNow(Date.now());
      if (!hidden) {
        dismissedOngoingRef.current = false;
        void closeOngoingWorkoutNotification();
      }
    };
    document.addEventListener("visibilitychange", syncVisibility);
    if (!needsClock) {
      return () => document.removeEventListener("visibilitychange", syncVisibility);
    }
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [needsClock]);

  // Keep the background workout notification updated in place for live sessions.
  useEffect(() => {
    if (!isLiveWorkout) {
      void closeOngoingWorkoutNotification();
      return;
    }
    if (!isHidden) return;
    if (dismissedOngoingRef.current) return;

    const { title, body } = buildActiveWorkoutNotification({
      workoutName: state.workoutName,
      elapsedSec,
      restRemainingSec,
      restRunning,
    });
    void showAppNotification(title, {
      body,
      icon: NOTIFICATION_ICON,
      tag: ONGOING_NOTIFICATION_TAG,
      silent: true,
    });
  }, [
    isLiveWorkout,
    state.workoutName,
    isHidden,
    elapsedSec,
    restRemainingSec,
    restRunning,
  ]);

  const stopScheduledAudio = useCallback(() => {
    if (keepaliveNodeRef.current) {
      try {
        keepaliveNodeRef.current.stop();
        keepaliveNodeRef.current.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
      keepaliveNodeRef.current = null;
    }
    for (const node of scheduledNodesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    scheduledNodesRef.current = [];
  }, []);

  const playChimeFallback = useCallback((ctx: AudioContext, startAt: number) => {
    const tones = [880, 1046.5, 1318.5];
    const created: OscillatorNode[] = [];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = startAt + idx * 0.16;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.36);
      created.push(osc);
    });
    return created;
  }, []);

  // Pre-schedule Web Audio + keepalive while rest is counting down so the
  // alarm still rings on time when the browser minimizes or throttles JS timers.
  useEffect(() => {
    stopScheduledAudio();
    if (!restRunning || state.restEndsAt === null) {
      scheduledEndsAtRef.current = null;
      return;
    }

    const endsAt = state.restEndsAt;
    const delayMs = Math.max(0, endsAt - Date.now());
    const timeoutId = window.setTimeout(() => setNow(Date.now()), delayMs + 25);

    const ctx = audioCtxRef.current;
    if (ctx) {
      void ctx.resume().catch(() => {});
      try {
        // Near-silent keepalive prevents mobile browsers from suspending the audio thread while minimized.
        const silentBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const keepalive = ctx.createBufferSource();
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0.0001;
        keepalive.buffer = silentBuf;
        keepalive.loop = true;
        keepalive.connect(silentGain);
        silentGain.connect(ctx.destination);
        keepalive.start();
        keepaliveNodeRef.current = keepalive;

        const startAt = ctx.currentTime + delayMs / 1000;
        if (audioBufferRef.current) {
          const alarmSrc = ctx.createBufferSource();
          alarmSrc.buffer = audioBufferRef.current;
          alarmSrc.connect(ctx.destination);
          alarmSrc.start(startAt);
          scheduledNodesRef.current = [alarmSrc];
        } else {
          scheduledNodesRef.current = playChimeFallback(ctx, startAt);
        }
        scheduledEndsAtRef.current = endsAt;
      } catch {
        scheduledEndsAtRef.current = null;
      }
    }

    return () => {
      window.clearTimeout(timeoutId);
      stopScheduledAudio();
    };
  }, [restRunning, state.restEndsAt, stopScheduledAudio, playChimeFallback]);

  // Rest finished: play the chime (if not already ringing via Web Audio) and show alert.
  useEffect(() => {
    if (!restRunning || (state.restEndsAt as number) > now) return;
    const finishedEndsAt = state.restEndsAt as number;
    const finishedRestDuration = state.restDurationSec;
    const alreadyScheduledInAudioThread =
      scheduledEndsAtRef.current === finishedEndsAt &&
      audioCtxRef.current?.state === "running";

    setState((prev) => ({
      ...prev,
      restEndsAt: null,
      restPausedSec: 0,
      restDurationSec: 0,
    }));

    if (!alreadyScheduledInAudioThread) {
      try {
        const el = audioRef.current;
        if (el) {
          el.currentTime = 0;
          void el.play().catch(() => {
            const ctx = audioCtxRef.current;
            if (ctx) {
              void ctx.resume().catch(() => {});
              playChimeFallback(ctx, ctx.currentTime);
            }
          });
        } else if (audioCtxRef.current) {
          const ctx = audioCtxRef.current;
          void ctx.resume().catch(() => {});
          playChimeFallback(ctx, ctx.currentTime);
        }
      } catch {
        // Audio is best-effort.
      }
    }

    try {
      navigator.vibrate?.([250, 120, 250, 120, 400]);
    } catch {
      // Vibration API is best-effort.
    }

    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      const { title, body } = buildRestDoneNotification({
        workoutActive: state.active,
        workoutName: state.workoutName,
        elapsedSec,
        restDurationSec: finishedRestDuration,
      });
      void showAppNotification(title, {
        body,
        icon: NOTIFICATION_ICON,
        tag: REST_DONE_NOTIFICATION_TAG,
        renotify: true,
        requireInteraction: true,
        silent: false,
        vibrate: [250, 120, 250, 120, 400],
      });
    }
  }, [
    restRunning,
    state.restEndsAt,
    state.restDurationSec,
    state.active,
    state.workoutName,
    elapsedSec,
    now,
    playChimeFallback,
  ]);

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
      setEditedDurationSec: makeSetter("editedDurationSec"),
      setWorkoutNotes: makeSetter("workoutNotes"),
      setBlocks: makeSetter("blocks"),
    }),
    [makeSetter]
  );

  const ensureAudio = useCallback(() => {
    // Created & resumed inside a tap so mobile browsers keep audio unlocked in the background.
    if (!audioRef.current && typeof Audio !== "undefined") {
      audioRef.current = new Audio("/sounds/rest-done.mp3");
      audioRef.current.preload = "auto";
    }
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      try {
        audioCtxRef.current = new AudioCtx();
      } catch {
        return;
      }
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    if (!audioFetchStartedRef.current) {
      audioFetchStartedRef.current = true;
      fetch("/sounds/rest-done.mp3")
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .then((buf) => (buf ? ctx.decodeAudioData(buf) : null))
        .then((decoded) => {
          if (decoded) audioBufferRef.current = decoded;
        })
        .catch(() => {
          // Chime oscillator fallback handles offline/decode failures.
        });
    }
  }, []);

  const startWorkout = useCallback(
    (init?: Partial<Omit<PersistedWorkout, "active">>) => {
      ensureAudio();
      dismissedOngoingRef.current = false;
      requestNotificationPermission();
      setState((prev) => ({
        ...EMPTY,
        draftUnit: weightUnitRef.current,
        restEndsAt: prev.restEndsAt,
        restPausedSec: prev.restPausedSec,
        restDurationSec: prev.restDurationSec,
        workoutStartedAt: new Date().toISOString(),
        ...init,
        active: true,
      }));
      setNow(Date.now());
    },
    [ensureAudio]
  );

  const endWorkout = useCallback(() => {
    dismissedOngoingRef.current = false;
    void closeOngoingWorkoutNotification();
    setState(EMPTY);
  }, []);

  const startRest = useCallback(
    (seconds: number) => {
      ensureAudio();
      dismissedOngoingRef.current = false;
      requestNotificationPermission();
      const t = Date.now();
      setNow(t);
      setState((prev) => ({
        ...prev,
        restEndsAt: t + seconds * 1000,
        restPausedSec: 0,
        restDurationSec: seconds,
      }));
    },
    [ensureAudio]
  );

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
  }, [ensureAudio]);

  const adjustRest = useCallback((deltaSec: number) => {
    setState((prev) => {
      const nextDuration = Math.max(0, prev.restDurationSec + deltaSec);
      if (prev.restEndsAt !== null) {
        return {
          ...prev,
          restEndsAt: Math.max(Date.now(), prev.restEndsAt + deltaSec * 1000),
          restDurationSec: nextDuration,
        };
      }
      return {
        ...prev,
        restPausedSec: Math.max(0, prev.restPausedSec + deltaSec),
        restDurationSec: nextDuration,
      };
    });
  }, []);

  const resetRest = useCallback(() => {
    setState((prev) => ({
      ...prev,
      restEndsAt: null,
      restPausedSec: 0,
      restDurationSec: 0,
    }));
  }, []);

  const value = useMemo<ActiveWorkoutContextValue>(
    () => ({
      hydrated,
      active: state.active,
      editingSessionId: state.editingSessionId,
      activeTemplateId: state.activeTemplateId,
      workoutName: state.workoutName,
      workoutStartedAt: state.workoutStartedAt,
      editedDurationSec: state.editedDurationSec,
      workoutNotes: state.workoutNotes,
      blocks: state.blocks,
      ...setters,
      startWorkout,
      endWorkout,
      restRunning,
      restHasRemaining,
      startRest,
      toggleRest,
      adjustRest,
      resetRest,
    }),
    [
      hydrated,
      state.active,
      state.editingSessionId,
      state.activeTemplateId,
      state.workoutName,
      state.workoutStartedAt,
      state.editedDurationSec,
      state.workoutNotes,
      state.blocks,
      setters,
      startWorkout,
      endWorkout,
      restRunning,
      restHasRemaining,
      startRest,
      toggleRest,
      adjustRest,
      resetRest,
    ]
  );

  const clockValue = useMemo<ActiveWorkoutClockValue>(
    () => ({ elapsedSec, restRemainingSec }),
    [elapsedSec, restRemainingSec]
  );

  return (
    <ActiveWorkoutContext.Provider value={value}>
      <ActiveWorkoutClockContext.Provider value={clockValue}>
        {children}
      </ActiveWorkoutClockContext.Provider>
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

export function useActiveWorkoutClock(): ActiveWorkoutClockValue {
  const ctx = useContext(ActiveWorkoutClockContext);
  if (!ctx) {
    throw new Error(
      "useActiveWorkoutClock must be used inside ActiveWorkoutProvider"
    );
  }
  return ctx;
}

/** Computes whole seconds between logged session timestamps, falling back to 0. */
export function getLoggedDurationSec(
  startedAt: string,
  endedAt: string | null | undefined
): number {
  if (!endedAt) return 0;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(endedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  return Math.max(0, Math.round((endMs - startMs) / 1000));
}

/** Shifts startedAt forward by durationSec so session sorting and history remain consistent. */
export function computeEndedAtFromDurationSec(
  startedAt: string,
  durationSec: number
): string {
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs)) {
    return new Date().toISOString();
  }
  const safeSec = Math.max(0, Math.round(durationSec));
  return new Date(startMs + safeSec * 1000).toISOString();
}

export function formatClock(totalSec: number): string {
  const safe =
    Number.isFinite(totalSec) && totalSec > 0 ? Math.floor(totalSec) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Converts open workout draft weight and distance inputs when the user switches units. */
export function convertDraftBlocksUnit(
  blocks: DraftExerciseBlock[],
  fromUnit: WeightUnit,
  toUnit: WeightUnit
): DraftExerciseBlock[] {
  if (fromUnit === toUnit) return blocks;
  const fromDistUnit = getPairedDistanceUnit(fromUnit);
  const toDistUnit = getPairedDistanceUnit(toUnit);
  return blocks.map((block) => ({
    ...block,
    sets: block.sets.map((s) => {
      let next = s;
      if (s.weight_input.trim() !== "") {
        const canonicalKg = resolveCanonicalWeightKg({
          originalWeightKg: s.original_weight_kg,
          originalDisplayInput: s.original_weight_display,
          currentInput: s.weight_input,
          unit: fromUnit,
        });
        const nextWeightDisplay = formatDisplayNumber(
          formatWeightValue(canonicalKg, toUnit)
        );
        next = {
          ...next,
          original_weight_kg: canonicalKg,
          original_weight_display: nextWeightDisplay,
          weight_input: nextWeightDisplay,
        };
      }
      if (s.distance_input.trim() !== "") {
        const canonicalKm = resolveCanonicalDistanceKm({
          originalDistanceKm: s.original_distance_km,
          originalDisplayInput: s.original_distance_display,
          currentInput: s.distance_input,
          unit: fromDistUnit,
        });
        const nextDistDisplay = formatDisplayNumber(
          formatDistanceValue(canonicalKm, toDistUnit)
        );
        next = {
          ...next,
          original_distance_km: canonicalKm,
          original_distance_display: nextDistDisplay,
          distance_input: nextDistDisplay,
        };
      }
      return next;
    }),
  }));
}
