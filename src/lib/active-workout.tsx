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
import { compareIsoTimestampsAsc } from "@/lib/dates";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
  resolveCanonicalDistanceKm,
  resolveCanonicalWeightKg,
  type WeightUnit,
} from "@/lib/units";
import {
  buildActiveWorkoutNotification,
  buildRestDoneNotification,
  closeNotificationByTag,
  detectAudioMimeType,
  formatClock,
  isScheduledAlarmActiveAtCompletion,
  NOTIFICATION_ICON,
  ONGOING_NOTIFICATION_TAG,
  playChimeFallback,
  preloadRestDoneAudioBytes,
  requestNotificationPermission,
  REST_DONE_NOTIFICATION_TAG,
  REST_DONE_SOUND_URL,
  REST_DONE_VIBRATION_PATTERN,
  showAppNotification,
  triggerRestVibration,
} from "@/lib/workout-alerts";

export {
  buildActiveWorkoutNotification,
  buildRestDoneNotification,
  detectAudioMimeType,
  formatClock,
  REST_DONE_VIBRATION_PATTERN,
  triggerRestVibration,
};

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
  const [prevActiveKey, setPrevActiveKey] = useState<string | null>(activeKey);
  if (activeKey !== prevActiveKey) {
    setPrevActiveKey(activeKey);
    if (!activeKey) {
      setHydratedKey(null);
      setState(EMPTY);
    }
  }
  const hydrated = Boolean(activeKey && hydratedKey === activeKey);
  const [now, setNow] = useState(() => Date.now());
  const [isHidden, setIsHidden] = useState(
    () => typeof document !== "undefined" && document.visibilityState !== "visible"
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioBlobUrlRef = useRef<string | null>(null);
  const rawAudioBytesRef = useRef<ArrayBuffer | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioDecodePromiseRef = useRef<Promise<void> | null>(null);
  const audioWarmupUnlockedRef = useRef(false);
  const isAlarmPlaybackActiveRef = useRef(false);
  const keepaliveNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const scheduledNodesRef = useRef<AudioScheduledSourceNode[]>([]);
  const scheduledEndsAtRef = useRef<number | null>(null);
  const scheduledStartCtxTimeRef = useRef<number | null>(null);
  const scheduledHasCustomBufferRef = useRef(false);
  const completedEndsAtRef = useRef<number | null>(null);
  const [audioBufferReady, setAudioBufferReady] = useState(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const dismissedOngoingRef = useRef(false);
  const weightUnitRef = useRef<WeightUnit>(profile.weight_unit);
  const latestWorkoutRef = useRef(state);
  const pendingPersistRef = useRef<{
    key: string;
    state: PersistedWorkout;
  } | null>(null);

  useEffect(() => {
    weightUnitRef.current = profile.weight_unit;
  }, [profile.weight_unit]);

  useEffect(() => {
    latestWorkoutRef.current = state;
  }, [state]);

  // Restore the draft for the signed-in user once the store is ready.
  useEffect(() => {
    if (!activeKey) {
      hydratedKeyRef.current = null;
      pendingPersistRef.current = null;
      return;
    }
    if (hydratedKeyRef.current === activeKey) return;
    hydratedKeyRef.current = activeKey;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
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
    });
    return () => {
      cancelled = true;
    };
  }, [activeKey]);

  // Convert open workout draft inputs whenever the user switches kg <-> lbs.
  const [prevWeightUnit, setPrevWeightUnit] = useState<WeightUnit>(
    profile.weight_unit
  );
  if (hydrated && profile.weight_unit !== prevWeightUnit) {
    setPrevWeightUnit(profile.weight_unit);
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
  }

  // Debounce localStorage writes for 150ms without flushing in cleanup on every keystroke.
  useEffect(() => {
    if (!hydrated || !activeKey) {
      pendingPersistRef.current = null;
      return;
    }
    if (!state.active && !state.restEndsAt && state.restPausedSec <= 0) {
      pendingPersistRef.current = null;
      try {
        window.localStorage.removeItem(activeKey);
      } catch {
        // Storage blocked: the workout still works in memory.
      }
      return;
    }

    pendingPersistRef.current = { key: activeKey, state };
    const timerId = window.setTimeout(() => {
      const pending = pendingPersistRef.current;
      if (!pending) return;
      pendingPersistRef.current = null;
      try {
        window.localStorage.setItem(pending.key, JSON.stringify(pending.state));
      } catch {
        // Storage full or blocked: the workout still works in memory.
      }
    }, 150);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [state, hydrated, activeKey]);

  // Flush any pending draft only when the page is hidden/unloaded, never on every state tick.
  useEffect(() => {
    const flushPending = () => {
      const pending = pendingPersistRef.current;
      if (!pending) return;
      pendingPersistRef.current = null;
      try {
        window.localStorage.setItem(pending.key, JSON.stringify(pending.state));
      } catch {
        // Storage full or blocked
      }
    };
    window.addEventListener("pagehide", flushPending);
    return () => {
      window.removeEventListener("pagehide", flushPending);
      flushPending();
    };
  }, []);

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
        void closeNotificationByTag(ONGOING_NOTIFICATION_TAG);
      }
    };
    document.addEventListener("visibilitychange", syncVisibility);
    if (!needsClock) {
      return () => document.removeEventListener("visibilitychange", syncVisibility);
    }
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [needsClock]);

  // Keep the background workout notification updated in place for live sessions.
  useEffect(() => {
    if (!isLiveWorkout) {
      void closeNotificationByTag(ONGOING_NOTIFICATION_TAG);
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

  const decodeAudioBufferIfReady = useCallback(() => {
    if (
      audioBufferRef.current ||
      !rawAudioBytesRef.current ||
      !audioCtxRef.current ||
      audioDecodePromiseRef.current
    ) {
      return;
    }
    const ctx = audioCtxRef.current;
    const copy = rawAudioBytesRef.current.slice(0);
    audioDecodePromiseRef.current = ctx
      .decodeAudioData(copy)
      .then((decoded) => {
        if (decoded) {
          audioBufferRef.current = decoded;
          setAudioBufferReady(true);
        }
      })
      .catch(() => {
        // HTMLAudioElement Blob fallback or oscillator chime handles decode errors.
      })
      .finally(() => {
        audioDecodePromiseRef.current = null;
      });
  }, []);

  const bindBlobAudioElement = useCallback((buf: ArrayBuffer) => {
    if (
      typeof Blob === "undefined" ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      return;
    }
    const mimeType = detectAudioMimeType(new Uint8Array(buf));
    const blobUrl = URL.createObjectURL(new Blob([buf], { type: mimeType }));
    const prevUrl = audioBlobUrlRef.current;
    audioBlobUrlRef.current = blobUrl;
    if (prevUrl && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(prevUrl);
    }

    if (typeof Audio !== "undefined") {
      if (!audioRef.current) {
        const el = new Audio(blobUrl);
        el.preload = "auto";
        audioRef.current = el;
      } else if (audioRef.current.paused || audioRef.current.error) {
        audioRef.current.src = blobUrl;
        audioRef.current.preload = "auto";
        audioRef.current.load();
      }
    }
  }, []);

  // Preload /sounds/rest-done.mp3 cleanly across Strict Mode remounts with detected container MIME.
  useEffect(() => {
    if (typeof fetch !== "function") return;
    let disposed = false;

    void preloadRestDoneAudioBytes().then((buf) => {
      if (!buf || disposed) return;
      rawAudioBytesRef.current = buf;
      bindBlobAudioElement(buf);
      decodeAudioBufferIfReady();
    });

    return () => {
      disposed = true;
      if (
        audioBlobUrlRef.current &&
        typeof URL !== "undefined" &&
        typeof URL.revokeObjectURL === "function"
      ) {
        URL.revokeObjectURL(audioBlobUrlRef.current);
        audioBlobUrlRef.current = null;
      }
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.removeAttribute("src");
          audioRef.current.load();
        } catch {
          // Ignore teardown media errors.
        }
      }
      audioWarmupUnlockedRef.current = false;
    };
  }, [bindBlobAudioElement, decodeAudioBufferIfReady]);

  const stopKeepaliveAudio = useCallback(() => {
    if (keepaliveNodeRef.current) {
      try {
        keepaliveNodeRef.current.stop();
        keepaliveNodeRef.current.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
      keepaliveNodeRef.current = null;
    }
  }, []);

  const stopAlarmAudio = useCallback(() => {
    isAlarmPlaybackActiveRef.current = false;
    for (const node of scheduledNodesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    scheduledNodesRef.current = [];
    scheduledEndsAtRef.current = null;
    scheduledStartCtxTimeRef.current = null;
    scheduledHasCustomBufferRef.current = false;
    const el = audioRef.current;
    if (el) {
      try {
        if (!el.paused) {
          el.pause();
        }
        el.currentTime = 0;
        el.muted = false;
      } catch {
        // Ignore media reset errors.
      }
    }
  }, []);

  const playRestDoneSound = useCallback(() => {
    const ctx = audioCtxRef.current;
    const playFromContext = async () => {
      if (!ctx) return;
      try {
        if (ctx.state !== "running") {
          await ctx.resume();
        }
        if (!audioBufferRef.current && rawAudioBytesRef.current) {
          decodeAudioBufferIfReady();
        }
        if (!audioBufferRef.current && audioDecodePromiseRef.current) {
          await audioDecodePromiseRef.current;
        }
        isAlarmPlaybackActiveRef.current = true;
        if (audioBufferRef.current) {
          const src = ctx.createBufferSource();
          src.buffer = audioBufferRef.current;
          src.connect(ctx.destination);
          src.onended = () => {
            scheduledNodesRef.current = scheduledNodesRef.current.filter(
              (n) => n !== src
            );
            if (scheduledNodesRef.current.length === 0) {
              isAlarmPlaybackActiveRef.current = false;
            }
          };
          src.start(ctx.currentTime);
          scheduledNodesRef.current = [src];
        } else {
          scheduledNodesRef.current = playChimeFallback(ctx, ctx.currentTime);
        }
      } catch {
        isAlarmPlaybackActiveRef.current = false;
      }
    };

    if (ctx && audioBufferRef.current) {
      void ctx.resume().catch(() => {});
      if (ctx.state === "running") {
        void playFromContext();
        return;
      }
    }

    if (!audioRef.current && rawAudioBytesRef.current) {
      bindBlobAudioElement(rawAudioBytesRef.current);
    }

    const el = audioRef.current;
    if (el && el.src) {
      try {
        isAlarmPlaybackActiveRef.current = true;
        el.muted = false;
        el.currentTime = 0;
        const p = el.play();
        if (p && typeof p.catch === "function") {
          void p.catch(() => playFromContext());
        }
        return;
      } catch {
        isAlarmPlaybackActiveRef.current = false;
        // Fall through to Web Audio playback.
      }
    }

    if (ctx) {
      void playFromContext();
      return;
    }

    if (typeof Audio !== "undefined") {
      try {
        const fallbackEl = new Audio(REST_DONE_SOUND_URL);
        isAlarmPlaybackActiveRef.current = true;
        audioRef.current = fallbackEl;
        void fallbackEl.play().catch(() => {
          isAlarmPlaybackActiveRef.current = false;
        });
      } catch {
        isAlarmPlaybackActiveRef.current = false;
      }
    }
  }, [bindBlobAudioElement, decodeAudioBufferIfReady]);

  // Pre-schedule Web Audio + keepalive while rest is counting down.
  useEffect(() => {
    stopKeepaliveAudio();
    if (!restRunning || state.restEndsAt === null) {
      return;
    }

    const endsAt = state.restEndsAt;
    completedEndsAtRef.current = null;
    const delayMs = Math.max(0, endsAt - Date.now());
    const timeoutId = window.setTimeout(() => setNow(Date.now()), delayMs + 25);

    const ctx = audioCtxRef.current;
    if (ctx) {
      void ctx.resume().catch(() => {});
      try {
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

        if (delayMs > 150) {
          const startAt = ctx.currentTime + delayMs / 1000;
          if (audioBufferRef.current) {
            const alarmSrc = ctx.createBufferSource();
            alarmSrc.buffer = audioBufferRef.current;
            alarmSrc.connect(ctx.destination);
            alarmSrc.onended = () => {
              scheduledNodesRef.current = scheduledNodesRef.current.filter(
                (n) => n !== alarmSrc
              );
              if (scheduledNodesRef.current.length === 0) {
                isAlarmPlaybackActiveRef.current = false;
              }
            };
            alarmSrc.start(startAt);
            scheduledNodesRef.current = [alarmSrc];
            scheduledStartCtxTimeRef.current = startAt;
            scheduledHasCustomBufferRef.current = true;
          } else {
            scheduledNodesRef.current = playChimeFallback(ctx, startAt);
            scheduledStartCtxTimeRef.current = startAt;
            scheduledHasCustomBufferRef.current = false;
          }
          scheduledEndsAtRef.current = endsAt;
        }
      } catch {
        scheduledEndsAtRef.current = null;
        scheduledStartCtxTimeRef.current = null;
        scheduledHasCustomBufferRef.current = false;
      }
    }

    return () => {
      window.clearTimeout(timeoutId);
      stopKeepaliveAudio();
      if (completedEndsAtRef.current !== endsAt) {
        stopAlarmAudio();
      } else {
        completedEndsAtRef.current = null;
      }
    };
  }, [
    restRunning,
    state.restEndsAt,
    audioBufferReady,
    stopKeepaliveAudio,
    stopAlarmAudio,
  ]);

  // Rest finished: play sound, vibrate device, and post notification.
  useEffect(() => {
    if (!restRunning || typeof state.restEndsAt !== "number") return;
    const finishedEndsAt = state.restEndsAt;
    const delayMs = Math.max(0, finishedEndsAt - Date.now());

    const timerId = window.setTimeout(() => {
      const current = latestWorkoutRef.current;
      if (current.restEndsAt !== finishedEndsAt) return;
      const finishedRestDuration = current.restDurationSec;
      const startedAtMs = current.workoutStartedAt
        ? Date.parse(current.workoutStartedAt)
        : Number.NaN;
      const currentElapsedSec =
        current.active && Number.isFinite(startedAtMs)
          ? Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000))
          : 0;

      const ctx = audioCtxRef.current;
      const customBufferAlreadyPlaying = isScheduledAlarmActiveAtCompletion({
        hasScheduledCustomBuffer: scheduledHasCustomBufferRef.current,
        scheduledEndsAt: scheduledEndsAtRef.current,
        finishedEndsAt,
        scheduledStartCtxTime: scheduledStartCtxTimeRef.current,
        ctxState: ctx?.state,
        ctxCurrentTime: ctx?.currentTime ?? 0,
        bufferDurationSec: audioBufferRef.current?.duration,
      });

      completedEndsAtRef.current = finishedEndsAt;
      if (customBufferAlreadyPlaying) {
        isAlarmPlaybackActiveRef.current = true;
      }

      scheduledEndsAtRef.current = null;
      scheduledStartCtxTimeRef.current = null;
      scheduledHasCustomBufferRef.current = false;

      setState((prev) => ({
        ...prev,
        restEndsAt: null,
        restPausedSec: 0,
        restDurationSec: 0,
      }));

      if (!customBufferAlreadyPlaying) {
        for (const node of scheduledNodesRef.current) {
          try {
            node.stop();
            node.disconnect();
          } catch {
            // Ignore already-stopped nodes.
          }
        }
        scheduledNodesRef.current = [];
        playRestDoneSound();
      }

      triggerRestVibration(REST_DONE_VIBRATION_PATTERN);

      const hiddenNow =
        typeof document !== "undefined" && document.visibilityState !== "visible";
      const { title, body } = buildRestDoneNotification({
        workoutActive: current.active,
        workoutName: current.workoutName,
        elapsedSec: currentElapsedSec,
        restDurationSec: finishedRestDuration,
      });
      void showAppNotification(title, {
        body,
        icon: NOTIFICATION_ICON,
        tag: REST_DONE_NOTIFICATION_TAG,
        renotify: true,
        requireInteraction: hiddenNow,
        silent: false,
        vibrate: REST_DONE_VIBRATION_PATTERN,
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [restRunning, state.restEndsAt, playRestDoneSound]);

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
    if (!rawAudioBytesRef.current && typeof fetch === "function") {
      void preloadRestDoneAudioBytes().then((buf) => {
        if (!buf) return;
        rawAudioBytesRef.current = buf;
        bindBlobAudioElement(buf);
        decodeAudioBufferIfReady();
      });
    } else if (rawAudioBytesRef.current && !audioBlobUrlRef.current) {
      bindBlobAudioElement(rawAudioBytesRef.current);
    }

    const el = audioRef.current;
    if (
      el &&
      audioBlobUrlRef.current &&
      !audioWarmupUnlockedRef.current &&
      !isAlarmPlaybackActiveRef.current
    ) {
      audioWarmupUnlockedRef.current = true;
      try {
        el.muted = true;
        const p = el.play();
        if (p && typeof p.then === "function") {
          void p
            .then(() => {
              if (!isAlarmPlaybackActiveRef.current) {
                el.pause();
                el.currentTime = 0;
                el.muted = false;
              }
            })
            .catch(() => {
              el.muted = false;
              audioWarmupUnlockedRef.current = false;
            });
        } else {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
        }
      } catch {
        el.muted = false;
        audioWarmupUnlockedRef.current = false;
      }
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
    decodeAudioBufferIfReady();
  }, [bindBlobAudioElement, decodeAudioBufferIfReady]);

  // Unlock MP3 + Web Audio on any user click or key press (covers persisted timers after reload).
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleUserGesture = () => {
      const ctxRunning = audioCtxRef.current?.state === "running";
      if (ctxRunning && audioWarmupUnlockedRef.current && audioBufferRef.current) {
        document.removeEventListener("click", handleUserGesture, true);
        document.removeEventListener("keydown", handleUserGesture, true);
        return;
      }
      ensureAudio();
    };
    document.addEventListener("click", handleUserGesture, {
      capture: true,
      passive: true,
    });
    document.addEventListener("keydown", handleUserGesture, {
      capture: true,
      passive: true,
    });
    return () => {
      document.removeEventListener("click", handleUserGesture, true);
      document.removeEventListener("keydown", handleUserGesture, true);
    };
  }, [ensureAudio]);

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
    stopKeepaliveAudio();
    stopAlarmAudio();
    void closeNotificationByTag(ONGOING_NOTIFICATION_TAG);
    setState(EMPTY);
  }, [stopKeepaliveAudio, stopAlarmAudio]);

  const startRest = useCallback(
    (seconds: number) => {
      stopAlarmAudio();
      ensureAudio();
      triggerRestVibration(25);
      dismissedOngoingRef.current = false;
      requestNotificationPermission();
      void closeNotificationByTag(REST_DONE_NOTIFICATION_TAG);
      const t = Date.now();
      setNow(t);
      setState((prev) => ({
        ...prev,
        restEndsAt: t + seconds * 1000,
        restPausedSec: 0,
        restDurationSec: seconds,
      }));
    },
    [ensureAudio, stopAlarmAudio]
  );

  const toggleRest = useCallback(() => {
    stopAlarmAudio();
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
          ? {
              ...prev,
              restEndsAt: t + prev.restPausedSec * 1000,
              restPausedSec: 0,
            }
          : prev
    );
  }, [ensureAudio, stopAlarmAudio]);

  const adjustRest = useCallback(
    (deltaSec: number) => {
      ensureAudio();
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
    },
    [ensureAudio]
  );

  const resetRest = useCallback(() => {
    stopAlarmAudio();
    setState((prev) => ({
      ...prev,
      restEndsAt: null,
      restPausedSec: 0,
      restDurationSec: 0,
    }));
  }, [stopAlarmAudio]);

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

/** Rebuilds Live Logger blocks from saved sets while keeping repeated blocks separate. */
export function groupSessionSetRowsIntoBlocks(
  sets: ReadonlyArray<DraftSetRow>,
  defaultRestSec: number
): DraftExerciseBlock[] {
  const rowsByExercise = new Map<string, DraftSetRow[]>();
  const exerciseOrder: string[] = [];

  for (const row of sets) {
    let bucket = rowsByExercise.get(row.exercise_id);
    if (!bucket) {
      bucket = [];
      rowsByExercise.set(row.exercise_id, bucket);
      exerciseOrder.push(row.exercise_id);
    }
    bucket.push(row);
  }

  const blocks: DraftExerciseBlock[] = [];
  for (const exerciseId of exerciseOrder) {
    const sorted = (rowsByExercise.get(exerciseId) ?? []).toSorted(
      (a, b) =>
        a.set_number - b.set_number ||
        (a.created_at && b.created_at
          ? compareIsoTimestampsAsc(a.created_at, b.created_at)
          : 0)
    );
    const seenBySetNumber = new Map<number, number>();
    const splitBlocks: DraftSetRow[][] = [];

    for (const row of sorted) {
      const occurrenceIdx = seenBySetNumber.get(row.set_number) ?? 0;
      seenBySetNumber.set(row.set_number, occurrenceIdx + 1);
      if (!splitBlocks[occurrenceIdx]) {
        splitBlocks[occurrenceIdx] = [];
      }
      splitBlocks[occurrenceIdx].push(row);
    }

    for (const blockRows of splitBlocks) {
      blocks.push({
        exercise_id: exerciseId,
        rest_sec: defaultRestSec,
        sets: blockRows,
      });
    }
  }

  return blocks;
}
