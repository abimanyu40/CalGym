"use client";

import React, { useMemo, useState } from "react";
import {
  Dumbbell,
  Play,
  Plus,
  Trash2,
  Check,
  Timer,
  Pause,
  RotateCcw,
  Award,
  CheckCircle2,
  AlertCircle,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  Button,
  Card,
  ConfirmDialog,
  Input,
  Label,
  ModalDialog,
  Select,
  startDirectionalViewTransition,
  StatusTag,
  type NavDirection,
} from "@/components/ui/primitives";
import { makeId, useCalGym } from "@/lib/store";
import type { MuscleGroup, TrackingType } from "@/data/seed-exercises";
import {
  formatDisplayNumber,
  formatDistanceValue,
  formatWeightValue,
  getPairedDistanceUnit,
  resolveCanonicalDistanceKm,
  resolveCanonicalWeightKg,
} from "@/lib/units";
import {
  buildLastExerciseSetsMap,
  calculateEpley1RM,
  calculateSessionStrengthVolumeKg,
  getCarryoverSetForIndex,
  type ExerciseLastSessionSummary,
} from "@/lib/fitness";
import {
  computeEndedAtFromDurationSec,
  formatClock,
  getLoggedDurationSec,
  useActiveWorkout,
  useActiveWorkoutClock,
  type DraftExerciseBlock,
  type DraftSetRow,
} from "@/lib/active-workout";

function RestTimerClockDisplay({
  restRunning,
}: {
  restRunning: boolean;
}) {
  const { restRemainingSec } = useActiveWorkoutClock();
  const statusLabel = restRunning
    ? "Running"
    : restRemainingSec > 0
      ? "Paused"
      : null;

  return (
    <div className="text-xl font-mono font-black text-[var(--text-primary)] tabular-nums">
      {formatClock(restRemainingSec)}
      {statusLabel && (
        <span className="ml-2 text-xs font-sans font-normal text-[var(--text-secondary)]">
          {statusLabel}
        </span>
      )}
    </div>
  );
}

function LiveElapsedClockDisplay() {
  const { elapsedSec } = useActiveWorkoutClock();
  return <>{formatClock(elapsedSec)}</>;
}

function DiscardWorkoutConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  editingSessionId,
  workoutName,
  completedSetsCount,
  totalSetsCount,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  editingSessionId: string | null;
  workoutName: string;
  completedSetsCount: number;
  totalSetsCount: number;
}) {
  const { elapsedSec } = useActiveWorkoutClock();
  if (!isOpen) return null;
  return (
    <ConfirmDialog
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title={
        editingSessionId
          ? "Cancel Editing Logged Session?"
          : "Discard Active Workout?"
      }
      message={
        editingSessionId
          ? `Discard your unsaved edits to "${workoutName.trim() || "Workout Session"}"? The original saved log will remain unchanged.`
          : `Discard "${workoutName.trim() || "Workout Session"}" (${completedSetsCount}/${totalSetsCount} sets, ${formatClock(elapsedSec)}) and stop the workout timer?`
      }
      confirmLabel={editingSessionId ? "Cancel Edit" : "Discard Workout"}
      cancelLabel="Keep Workout"
      tone="danger"
    />
  );
}

const MUSCLE_GROUPS: MuscleGroup[] = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Legs",
  "Core",
  "Cardio",
];

const GYM_TAB_ORDER = ["logger", "logs", "templates", "catalog"] as const;
type GymTab = (typeof GYM_TAB_ORDER)[number];
const REST_PRESETS = [60, 90, 120, 180] as const;

export default function GymPage() {
  const {
    profile,
    exercises,
    templates,
    workoutSessions,
    updateProfile,
    addCustomExercise,
    deleteCustomExercise,
    createTemplate,
    deleteTemplate,
    saveWorkoutSession,
    deleteWorkoutSession,
  } = useCalGym();

  const weightUnit = profile.weight_unit;
  const distUnit = getPairedDistanceUnit(weightUnit);

  const [activeTab, setActiveTab] = useState<GymTab>("logger");
  const [tabTransition, setTabTransition] = useState<{
    dir: NavDirection;
    animateCss: boolean;
  }>({
    dir: "forward",
    animateCss: false,
  });

  const switchGymTab = (nextTab: GymTab) => {
    if (nextTab === activeTab) return;
    const dir: NavDirection =
      GYM_TAB_ORDER.indexOf(nextTab) >= GYM_TAB_ORDER.indexOf(activeTab)
        ? "forward"
        : "backward";
    startDirectionalViewTransition(dir, (usedVt) => {
      setActiveTab(nextTab);
      setTabTransition({ dir, animateCss: !usedVt });
    });
  };

  // Active workout draft + timers live in a shared provider so they survive
  // tab switches and app restarts.
  const {
    active: workoutActive,
    editingSessionId,
    activeTemplateId,
    workoutName,
    setWorkoutName,
    workoutStartedAt,
    editedDurationSec,
    setEditedDurationSec,
    workoutNotes,
    blocks,
    setBlocks,
    startWorkout,
    endWorkout,
    restRunning,
    restHasRemaining,
    startRest: startRestCountdown,
    toggleRest,
    adjustRest,
    resetRest,
  } = useActiveWorkout();
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const [customRestDraft, setCustomRestDraft] = useState<string | null>(null);
  const [isCustomRestFocused, setIsCustomRestFocused] = useState(false);
  const [durationMinDraft, setDurationMinDraft] = useState<string | null>(null);

  // Modals
  const [isAddExerciseModalOpen, setIsAddExerciseModalOpen] = useState(false);
  const [isCustomExerciseModalOpen, setIsCustomExerciseModalOpen] =
    useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);
  const [isSaveConfirmModalOpen, setIsSaveConfirmModalOpen] = useState(false);
  const [isDiscardConfirmModalOpen, setIsDiscardConfirmModalOpen] =
    useState(false);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<
    string | null
  >(null);
  const [pendingReplaceConfirm, setPendingReplaceConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [isSavingSession, setIsSavingSession] = useState(false);

  // Catalog filter state
  const [catalogMuscleFilter, setCatalogMuscleFilter] = useState<
    MuscleGroup | "All"
  >("All");
  const [catalogSearch, setCatalogSearch] = useState("");

  // Custom Exercise form state
  const [customExName, setCustomExName] = useState("");
  const [customExMuscle, setCustomExMuscle] = useState<MuscleGroup>("Chest");
  const [customExEquipment, setCustomExEquipment] = useState("Dumbbell");
  const [customExType, setCustomExType] = useState<TrackingType>("strength");

  // New Template form state (string inputs so mobile backspacing never snaps mid-edit)
  const [newTplName, setNewTplName] = useState("");
  const [newTplItems, setNewTplItems] = useState<
    Array<{
      exercise_id: string;
      target_sets: string;
      target_reps: string;
      rest_sec: number;
    }>
  >([
    {
      exercise_id: "10000000-0000-4000-8000-000000000001",
      target_sets: "3",
      target_reps: "8",
      rest_sec: 90,
    },
  ]);

  const exerciseMap = useMemo(() => {
    const map = new Map<string, (typeof exercises)[number]>();
    for (const ex of exercises) {
      map.set(ex.id, ex);
    }
    return map;
  }, [exercises]);

  // Last finished workout per exercise (with per-set completed values)
  const lastExerciseHistoryMap = useMemo(
    () => buildLastExerciseSetsMap(workoutSessions, editingSessionId),
    [workoutSessions, editingSessionId]
  );

  const buildCarryoverDraftRow = (params: {
    exerciseId: string;
    isCardio: boolean;
    setNumber: number;
    setIndex: number;
    summary?: ExerciseLastSessionSummary;
    fallbackReps?: number;
    restSec: number;
  }): DraftSetRow => {
    const matched = getCarryoverSetForIndex(params.summary, params.setIndex);
    if (params.isCardio) {
      const hasDist =
        matched?.distance_km !== null && matched?.distance_km !== undefined;
      const distKm = matched?.distance_km ?? 3;
      const distStr = formatDisplayNumber(formatDistanceValue(distKm, distUnit));
      return {
        id: makeId(),
        exercise_id: params.exerciseId,
        set_number: params.setNumber,
        original_weight_kg: null,
        original_weight_display: "",
        weight_input: "",
        reps_input: "",
        duration_input: String(matched?.duration_min ?? 20),
        original_distance_km: hasDist ? (matched?.distance_km ?? null) : null,
        original_distance_display: hasDist ? distStr : "",
        distance_input: distStr,
        completed: false,
        rest_sec: params.restSec,
      };
    }

    const hasWeight =
      matched?.weight_kg !== null && matched?.weight_kg !== undefined;
    const weightKg = matched?.weight_kg ?? 40;
    const weightStr = formatDisplayNumber(
      formatWeightValue(weightKg, weightUnit)
    );
    return {
      id: makeId(),
      exercise_id: params.exerciseId,
      set_number: params.setNumber,
      original_weight_kg: hasWeight ? (matched?.weight_kg ?? null) : null,
      original_weight_display: hasWeight ? weightStr : "",
      weight_input: weightStr,
      reps_input: String(matched?.reps ?? params.fallbackReps ?? 10),
      duration_input: "",
      original_distance_km: null,
      original_distance_display: "",
      distance_input: "",
      completed: false,
      rest_sec: params.restSec,
    };
  };

  const effectiveRestSec = useMemo(() => {
    if (customRestDraft !== null && customRestDraft.trim() !== "") {
      const parsed = Number(customRestDraft);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(600, Math.max(15, Math.round(parsed)));
      }
    }
    return profile.default_rest_sec;
  }, [customRestDraft, profile.default_rest_sec]);

  const applyCustomRestSeconds = (
    rawSeconds: number,
    clearDraft: boolean = true
  ) => {
    const clamped = Math.min(600, Math.max(15, Math.round(rawSeconds || 90)));
    if (clearDraft) {
      setCustomRestDraft(null);
    }
    void updateProfile({ default_rest_sec: clamped });
    setBlocks((prev) =>
      prev.map((b) => ({
        ...b,
        rest_sec: clamped,
        sets: b.sets.map((s) => ({ ...s, rest_sec: clamped })),
      }))
    );
  };

  const stepCustomRestSeconds = (delta: number) => {
    const base = effectiveRestSec;
    const next = Math.min(600, Math.max(15, base + delta));
    applyCustomRestSeconds(next, true);
  };

  const applyTemplateIntoLogger = (
    tpl: (typeof templates)[number],
    switchTab: boolean
  ) => {
    const nextBlocks: DraftExerciseBlock[] = tpl.exercises.map((te) => {
      const ex = exerciseMap.get(te.exercise_id);
      const isCardio = ex?.tracking_type === "cardio";
      const summary = lastExerciseHistoryMap.get(te.exercise_id);

      const sets: DraftSetRow[] = Array.from({
        length: isCardio ? 1 : te.target_sets,
      }).map((_, idx) =>
        buildCarryoverDraftRow({
          exerciseId: te.exercise_id,
          isCardio,
          setNumber: idx + 1,
          setIndex: idx,
          summary,
          fallbackReps: te.target_reps,
          restSec: effectiveRestSec,
        })
      );

      return {
        exercise_id: te.exercise_id,
        rest_sec: effectiveRestSec,
        sets,
      };
    });

    setDurationMinDraft(null);
    setIsSaveConfirmModalOpen(false);
    startWorkout({
      activeTemplateId: tpl.id,
      workoutName: tpl.name,
      blocks: nextBlocks,
    });
    if (switchTab) {
      switchGymTab("logger");
    }
  };

  const loadTemplateIntoLogger = (
    templateId: string,
    switchTab: boolean = true
  ) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    if (workoutActive && blocks.length > 0) {
      setPendingReplaceConfirm({
        title: "Replace Active Workout?",
        message: `Replace your current workout with "${tpl.name}"? Unsaved sets will be lost.`,
        confirmLabel: "Replace Workout",
        onConfirm: () => applyTemplateIntoLogger(tpl, switchTab),
      });
      return;
    }
    applyTemplateIntoLogger(tpl, switchTab);
  };

  const applySessionForEdit = (sess: (typeof workoutSessions)[number]) => {
    const grouped = new Map<string, DraftSetRow[]>();
    for (const s of sess.sets) {
      const wDisp =
        s.weight_kg !== null && s.weight_kg !== undefined
          ? formatDisplayNumber(formatWeightValue(s.weight_kg, weightUnit))
          : "";
      const dDisp =
        s.distance_km !== null && s.distance_km !== undefined
          ? formatDisplayNumber(formatDistanceValue(s.distance_km, distUnit))
          : "";

      const row: DraftSetRow = {
        id: s.id,
        exercise_id: s.exercise_id,
        set_number: s.set_number,
        original_weight_kg: s.weight_kg,
        original_weight_display: wDisp,
        weight_input: wDisp,
        reps_input: s.reps !== null ? String(s.reps) : "",
        duration_input: s.duration_min !== null ? String(s.duration_min) : "",
        original_distance_km: s.distance_km,
        original_distance_display: dDisp,
        distance_input: dDisp,
        completed: s.completed,
        rest_sec: profile.default_rest_sec,
        created_at: s.created_at,
      };

      const existing = grouped.get(s.exercise_id) ?? [];
      existing.push(row);
      grouped.set(s.exercise_id, existing);
    }

    const nextBlocks: DraftExerciseBlock[] = Array.from(grouped.entries()).map(
      ([exId, rows]) => ({
        exercise_id: exId,
        rest_sec: profile.default_rest_sec,
        sets: rows,
      })
    );

    const loggedSec = getLoggedDurationSec(sess.started_at, sess.ended_at);
    setDurationMinDraft(null);
    setIsSaveConfirmModalOpen(false);
    startWorkout({
      editingSessionId: sess.id,
      activeTemplateId: sess.template_id,
      workoutName: sess.name,
      workoutStartedAt: sess.started_at,
      editedDurationSec: loggedSec,
      workoutNotes: sess.notes ?? "",
      blocks: nextBlocks,
    });
    switchGymTab("logger");
  };

  const loadExistingSessionForEdit = (sessionId: string) => {
    const sess = workoutSessions.find((s) => s.id === sessionId);
    if (!sess) return;
    if (workoutActive && blocks.length > 0) {
      setPendingReplaceConfirm({
        title: "Discard Current Workout?",
        message: `Discard your current active workout and edit "${sess.name}"?`,
        confirmLabel: "Discard & Edit Session",
        onConfirm: () => applySessionForEdit(sess),
      });
      return;
    }
    applySessionForEdit(sess);
  };

  const addExerciseToWorkout = (exerciseId: string) => {
    const ex = exerciseMap.get(exerciseId);
    if (!ex) return;

    const isCardio = ex.tracking_type === "cardio";
    const summary = lastExerciseHistoryMap.get(ex.id);
    const newRow = buildCarryoverDraftRow({
      exerciseId: ex.id,
      isCardio,
      setNumber: 1,
      setIndex: 0,
      summary,
      fallbackReps: 10,
      restSec: effectiveRestSec,
    });

    const newBlock: DraftExerciseBlock = {
      exercise_id: ex.id,
      rest_sec: effectiveRestSec,
      sets: [newRow],
    };
    if (workoutActive) {
      setBlocks((prev) => [...prev, newBlock]);
    } else {
      startWorkout({ workoutName: "Custom Session", blocks: [newBlock] });
    }
    setIsAddExerciseModalOpen(false);
  };

  const addSetToBlock = (blockIndex: number) => {
    setBlocks((prev) =>
      prev.map((b, idx) => {
        if (idx !== blockIndex) return b;
        const lastSet = b.sets[b.sets.length - 1];
        const nextIndex = b.sets.length;
        const nextSetNumber = nextIndex + 1;
        const ex = exerciseMap.get(b.exercise_id);
        const isCardio = ex?.tracking_type === "cardio";
        const summary = lastExerciseHistoryMap.get(b.exercise_id);
        const lastMatched = getCarryoverSetForIndex(summary, nextIndex - 1);
        const hasDistinctNextHistory = Boolean(summary && summary.sets[nextIndex]);
        const prevBaselineUnedited = Boolean(
          lastSet &&
            lastMatched &&
            (isCardio
              ? lastSet.duration_input === String(lastMatched.duration_min ?? 20) &&
                lastSet.distance_input ===
                  formatDisplayNumber(
                    formatDistanceValue(lastMatched.distance_km ?? 3, distUnit)
                  )
              : lastSet.weight_input ===
                  formatDisplayNumber(
                    formatWeightValue(lastMatched.weight_kg ?? 40, weightUnit)
                  ) &&
                (lastMatched.reps === null ||
                  lastSet.reps_input === String(lastMatched.reps)))
        );

        const nextRow: DraftSetRow =
          hasDistinctNextHistory && prevBaselineUnedited
            ? buildCarryoverDraftRow({
                exerciseId: b.exercise_id,
                isCardio,
                setNumber: nextSetNumber,
                setIndex: nextIndex,
                summary,
                fallbackReps: Number(lastSet?.reps_input) || 10,
                restSec: b.rest_sec,
              })
            : {
                id: makeId(),
                exercise_id: b.exercise_id,
                set_number: nextSetNumber,
                original_weight_kg: lastSet?.original_weight_kg ?? null,
                original_weight_display: lastSet?.original_weight_display ?? "",
                weight_input:
                  lastSet?.weight_input ??
                  formatDisplayNumber(formatWeightValue(40, weightUnit)),
                reps_input: lastSet?.reps_input ?? "10",
                duration_input: lastSet?.duration_input ?? "20",
                original_distance_km: lastSet?.original_distance_km ?? null,
                original_distance_display:
                  lastSet?.original_distance_display ?? "",
                distance_input:
                  lastSet?.distance_input ??
                  formatDisplayNumber(formatDistanceValue(3, distUnit)),
                completed: false,
                rest_sec: b.rest_sec,
              };

        return {
          ...b,
          sets: [...b.sets, nextRow],
        };
      })
    );
  };

  const removeSetFromBlock = (blockIndex: number, setIndex: number) => {
    setBlocks((prev) =>
      prev
        .map((b, idx) => {
          if (idx !== blockIndex) return b;
          const filtered = b.sets
            .filter((_, sIdx) => sIdx !== setIndex)
            .map((s, i) => ({ ...s, set_number: i + 1 }));
          return { ...b, sets: filtered };
        })
        .filter((b) => b.sets.length > 0)
    );
  };

  const updateSetField = (
    blockIndex: number,
    setIndex: number,
    patch: Partial<DraftSetRow>
  ) => {
    const currentSet = blocks[blockIndex]?.sets[setIndex];
    if (patch.completed === true && currentSet && !currentSet.completed) {
      startRestCountdown(effectiveRestSec);
    }
    setBlocks((prev) =>
      prev.map((b, bIdx) => {
        if (bIdx !== blockIndex) return b;
        return {
          ...b,
          sets: b.sets.map((s, sIdx) => {
            if (sIdx !== setIndex) return s;
            return { ...s, ...patch };
          }),
        };
      })
    );
  };

  // Live session strength volume calculation
  const liveStrengthVolumeKg = useMemo(() => {
    const flat = blocks.flatMap((b) => {
      const ex = exerciseMap.get(b.exercise_id);
      const tType = ex?.tracking_type ?? "strength";
      return b.sets.map((s) => ({
        exercise_id: b.exercise_id,
        tracking_type: tType,
        weight_kg:
          tType === "strength"
            ? resolveCanonicalWeightKg({
                originalWeightKg: s.original_weight_kg,
                originalDisplayInput: s.original_weight_display,
                currentInput: s.weight_input,
                unit: weightUnit,
              })
            : null,
        reps: tType === "strength" ? Number(s.reps_input) || 0 : null,
        completed: s.completed,
      }));
    });
    return calculateSessionStrengthVolumeKg(flat);
  }, [blocks, exerciseMap, weightUnit]);

  const totalSetsCount = blocks.reduce((acc, b) => acc + b.sets.length, 0);
  const completedSetsCount = blocks.reduce(
    (acc, b) => acc + b.sets.filter((s) => s.completed).length,
    0
  );

  const resolveValidatedDurationSec = ():
    | { ok: true; durationSec: number | null }
    | { ok: false; error: string } => {
    if (!editingSessionId) {
      return { ok: true, durationSec: null };
    }
    if (durationMinDraft !== null) {
      const trimmed = durationMinDraft.trim();
      const mins = Number(trimmed);
      if (!trimmed || !Number.isFinite(mins) || mins < 0) {
        return {
          ok: false,
          error: "Workout duration (min) must be 0 or greater.",
        };
      }
      return { ok: true, durationSec: Math.round(mins * 60) };
    }
    return { ok: true, durationSec: Math.max(0, editedDurationSec ?? 0) };
  };

  const buildValidatedSaveSets = ():
    | {
        ok: true;
        sets: Array<{
          id: string;
          exercise_id: string;
          set_number: number;
          weight_kg: number | null;
          reps: number | null;
          duration_min: number | null;
          distance_km: number | null;
          completed: boolean;
          created_at?: string;
        }>;
      }
    | { ok: false; error: string } => {
    const flatSets: Array<{
      id: string;
      exercise_id: string;
      set_number: number;
      weight_kg: number | null;
      reps: number | null;
      duration_min: number | null;
      distance_km: number | null;
      completed: boolean;
      created_at?: string;
    }> = [];

    for (const block of blocks) {
      const ex = exerciseMap.get(block.exercise_id);
      if (!ex) continue;

      for (const s of block.sets) {
        if (!s.completed) continue;

        if (ex.tracking_type === "strength") {
          const weightKg = resolveCanonicalWeightKg({
            originalWeightKg: s.original_weight_kg,
            originalDisplayInput: s.original_weight_display,
            currentInput: s.weight_input,
            unit: weightUnit,
          });
          const reps = Math.round(Number(s.reps_input) || 0);
          if (weightKg < 0 || reps <= 0) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} requires reps greater than 0.`,
            };
          }
          flatSets.push({
            id: s.id,
            exercise_id: ex.id,
            set_number: s.set_number,
            weight_kg: weightKg,
            reps,
            duration_min: null,
            distance_km: null,
            completed: true,
            created_at: s.created_at,
          });
        } else {
          const durationMin = Number(s.duration_input) || 0;
          const distanceKm = resolveCanonicalDistanceKm({
            originalDistanceKm: s.original_distance_km,
            originalDisplayInput: s.original_distance_display,
            currentInput: s.distance_input,
            unit: distUnit,
          });

          if (durationMin <= 0 && distanceKm <= 0) {
            return {
              ok: false,
              error: `${ex.name} requires duration (min) or distance (${distUnit}) greater than 0.`,
            };
          }

          flatSets.push({
            id: s.id,
            exercise_id: ex.id,
            set_number: s.set_number,
            weight_kg: null,
            reps: null,
            duration_min: durationMin > 0 ? durationMin : null,
            distance_km: distanceKm > 0 ? distanceKm : null,
            completed: true,
            created_at: s.created_at,
          });
        }
      }
    }

    if (flatSets.length === 0) {
      return {
        ok: false,
        error: "Complete at least one set before saving the workout session.",
      };
    }

    return { ok: true, sets: flatSets };
  };

  const requestSaveConfirmation = () => {
    setFeedback(null);
    const durCheck = resolveValidatedDurationSec();
    if (!durCheck.ok) {
      setFeedback({ tone: "error", text: durCheck.error });
      return;
    }
    const setsCheck = buildValidatedSaveSets();
    if (!setsCheck.ok) {
      setFeedback({ tone: "error", text: setsCheck.error });
      return;
    }
    setIsSaveConfirmModalOpen(true);
  };

  const confirmAndSaveWorkout = async () => {
    setFeedback(null);
    const durCheck = resolveValidatedDurationSec();
    if (!durCheck.ok) {
      setIsSaveConfirmModalOpen(false);
      setFeedback({ tone: "error", text: durCheck.error });
      return;
    }
    const setsCheck = buildValidatedSaveSets();
    if (!setsCheck.ok) {
      setIsSaveConfirmModalOpen(false);
      setFeedback({ tone: "error", text: setsCheck.error });
      return;
    }

    const wasEditing = editingSessionId !== null;
    const startedAt = workoutStartedAt || new Date().toISOString();
    const endedAt = wasEditing
      ? computeEndedAtFromDurationSec(startedAt, durCheck.durationSec ?? 0)
      : new Date().toISOString();

    setIsSavingSession(true);
    try {
      const saved = await saveWorkoutSession({
        id: editingSessionId ?? undefined,
        template_id: activeTemplateId,
        name: workoutName.trim() || "Workout Session",
        started_at: startedAt,
        ended_at: endedAt,
        notes: workoutNotes.trim() || null,
        sets: setsCheck.sets,
      });

      const prCount = saved.sets.filter((s) => s.is_pr).length;
      setIsSaveConfirmModalOpen(false);
      setDurationMinDraft(null);
      endWorkout();
      setFeedback({
        tone: "success",
        text: `${wasEditing ? "Updated" : "Saved"} "${saved.name}" (${
          saved.sets.length
        } completed sets${prCount > 0 ? `, ${prCount} new strength PR!` : ""}).`,
      });
    } finally {
      setIsSavingSession(false);
    }
  };

  const handleCreateCustomExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (customExName.trim().length < 2) return;

    const created = await addCustomExercise({
      name: customExName,
      muscle_group: customExMuscle,
      equipment: customExEquipment || "Bodyweight",
      tracking_type: customExType,
    });

    setCustomExName("");
    setIsCustomExerciseModalOpen(false);
    setFeedback({
      tone: "success",
      text: `Added custom ${created.tracking_type} exercise "${created.name}".`,
    });
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim() || newTplItems.length === 0) return;

    await createTemplate({
      name: newTplName,
      exercises: newTplItems.map((item) => ({
        exercise_id: item.exercise_id,
        target_sets: Math.min(
          20,
          Math.max(1, Math.round(Number(item.target_sets) || 3))
        ),
        target_reps: Math.min(
          200,
          Math.max(1, Math.round(Number(item.target_reps) || 10))
        ),
        rest_sec: item.rest_sec,
      })),
    });

    setNewTplName("");
    setIsTemplateModalOpen(false);
    setFeedback({
      tone: "success",
      text: `Created workout routine template "${newTplName}".`,
    });
  };

  const filteredCatalog = exercises.filter((ex) => {
    const matchesGroup =
      catalogMuscleFilter === "All" || ex.muscle_group === catalogMuscleFilter;
    const matchesSearch =
      !catalogSearch.trim() ||
      ex.name.toLowerCase().includes(catalogSearch.trim().toLowerCase()) ||
      ex.equipment.toLowerCase().includes(catalogSearch.trim().toLowerCase());
    return matchesGroup && matchesSearch;
  });

  const formatLatestExerciseSpec = (
    ex: (typeof exercises)[number],
    summary?: ExerciseLastSessionSummary
  ): string | null => {
    if (!summary || summary.sets.length === 0) return null;
    const latestSet = summary.sets[summary.sets.length - 1];
    if (ex.tracking_type === "cardio") {
      return `${latestSet.duration_min ?? 0} min, ${formatDisplayNumber(
        formatDistanceValue(latestSet.distance_km ?? 0, distUnit)
      )} ${distUnit}`;
    }
    return `${formatDisplayNumber(
      formatWeightValue(latestSet.weight_kg ?? 0, weightUnit)
    )} ${weightUnit} x ${latestSet.reps ?? 0} reps`;
  };

  const formatSessionDuration = (
    startIso: string,
    endIso: string | null | undefined
  ): string | null => {
    if (!endIso) return null;
    const startMs = Date.parse(startIso);
    const endMs = Date.parse(endIso);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return null;
    }
    const mins = Math.max(1, Math.round((endMs - startMs) / 60000));
    return `${mins} min`;
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Gym
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
            Track strength sets, cardio intervals, rest timers, and personal records ({weightUnit}/{distUnit}).
          </p>
        </div>

        {(() => {
          const gymTabs = [
            { id: "logger", label: "Live Logger" },
            { id: "logs", label: `Past Logs (${workoutSessions.length})` },
            { id: "templates", label: `Templates (${templates.length})` },
            { id: "catalog", label: `Exercises (${exercises.length})` },
          ] as const;
          const activeTabIndex = Math.max(
            0,
            gymTabs.findIndex((t) => t.id === activeTab)
          );
          return (
            <div className="w-full sm:w-auto rounded-2xl sm:rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] p-1">
              <div
                role="tablist"
                aria-label="Gym tracker sections"
                className="relative grid grid-cols-2 grid-rows-2 sm:grid-cols-4 sm:grid-rows-1"
              >
                <span
                  aria-hidden="true"
                  style={
                    {
                      "--tab-x": `${(activeTabIndex % 2) * 100}%`,
                      "--tab-y": `${Math.floor(activeTabIndex / 2) * 100}%`,
                      "--tab-x-sm": `${activeTabIndex * 100}%`,
                    } as React.CSSProperties
                  }
                  className="segmented-pill-4 pointer-events-none absolute top-0 left-0 w-1/2 h-1/2 sm:w-1/4 sm:h-full rounded-xl sm:rounded-full bg-[var(--accent-primary)]"
                />
                {gymTabs.map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => switchGymTab(tab.id)}
                      className={`relative z-10 min-h-[44px] rounded-xl sm:rounded-full px-3 py-1.5 text-xs font-bold transition-colors duration-200 ${
                        selected
                          ? "text-white"
                          : "text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </div>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`ui-popup-enter rounded-2xl border p-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
            feedback.tone === "error"
              ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
              : "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {feedback.tone === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ui-btn rounded-full px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-surface)]/40 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Built-in Rest Timer Control Bar (Always accessible with Pause button and customizable rest time) */}
      <Card
        className={`p-3.5 sm:p-4 space-y-3 transition-colors duration-200 ${
          restRunning
            ? "border-[var(--accent-primary)] bg-[var(--bg-muted)]"
            : "border-[var(--border-strong)] bg-[var(--bg-muted)]"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Rest Timer
              </div>
              <RestTimerClockDisplay restRunning={restRunning} />
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {(() => {
            const presetMatchIndex = REST_PRESETS.indexOf(
              effectiveRestSec as (typeof REST_PRESETS)[number]
            );
            const isPresetSelected =
              !isCustomRestFocused && presetMatchIndex !== -1;
            const isCustomSlotActive =
              isCustomRestFocused || presetMatchIndex === -1;

            return (
              <>
                <div
                  role="group"
                  aria-label="Rest duration presets"
                  className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1"
                >
                  <div className="relative grid grid-cols-4 items-center">
                    <span
                      aria-hidden="true"
                      style={
                        {
                          "--tab-index": isPresetSelected ? presetMatchIndex : 0,
                        } as React.CSSProperties
                      }
                      className={`segmented-pill-4-inline pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-full bg-[var(--accent-primary)] ${
                        isPresetSelected ? "opacity-100" : "opacity-0"
                      }`}
                    />
                    {REST_PRESETS.map((presetSec, idx) => {
                      const isSelected =
                        isPresetSelected && presetMatchIndex === idx;
                      return (
                        <button
                          key={presetSec}
                          type="button"
                          onClick={() => {
                            setIsCustomRestFocused(false);
                            applyCustomRestSeconds(presetSec, true);
                          }}
                          className={`relative z-10 min-h-[38px] rounded-full px-2 py-1 text-xs font-bold tabular-nums transition-colors duration-200 ${
                            isSelected
                              ? "text-white"
                              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {presetSec}s
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className={`w-full inline-flex items-center justify-between rounded-full border bg-[var(--bg-surface)] p-1 gap-1 transition-colors duration-200 ${
                    isCustomSlotActive
                      ? "border-[var(--accent-primary)]"
                      : "border-[var(--border-strong)]"
                  }`}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => stepCustomRestSeconds(-5)}
                    aria-label="Decrease rest time by 5 seconds"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>-5s</span>
                  </Button>

                  <label
                    htmlFor="custom-rest-sec-input"
                    className="min-w-[112px] px-2 text-center leading-tight cursor-text"
                  >
                    <div className="inline-flex items-baseline justify-center gap-1 text-xs font-bold text-[var(--text-primary)] tabular-nums">
                      <input
                        id="custom-rest-sec-input"
                        type="number"
                        inputMode="numeric"
                        min={15}
                        max={600}
                        step={5}
                        aria-label="Custom rest duration in seconds"
                        value={customRestDraft ?? String(profile.default_rest_sec)}
                        onFocus={(e) => {
                          setIsCustomRestFocused(true);
                          e.currentTarget.select();
                        }}
                        onChange={(e) => {
                          setCustomRestDraft(e.target.value);
                        }}
                        onBlur={() => {
                          setIsCustomRestFocused(false);
                          if (customRestDraft !== null) {
                            const parsed = Number(customRestDraft);
                            if (Number.isFinite(parsed) && parsed > 0) {
                              applyCustomRestSeconds(parsed, true);
                            } else {
                              setCustomRestDraft(null);
                            }
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          } else if (e.key === "ArrowUp") {
                            e.preventDefault();
                            stepCustomRestSeconds(5);
                          } else if (e.key === "ArrowDown") {
                            e.preventDefault();
                            stepCustomRestSeconds(-5);
                          }
                        }}
                        className="w-10 bg-transparent text-right text-xs font-bold text-[var(--text-primary)] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <span>sec</span>
                    </div>
                    <div
                      className={`text-[11px] font-mono ${
                        isCustomSlotActive
                          ? "text-[var(--accent-text)] font-semibold"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      Custom Rest
                    </div>
                  </label>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => stepCustomRestSeconds(5)}
                    aria-label="Increase rest time by 5 seconds"
                  >
                    <span>+5s</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </>
            );
          })()}

          {restHasRemaining ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={toggleRest}
              >
                {restRunning ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Resume</span>
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => adjustRest(-15)}
              >
                <span>-15s</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => adjustRest(15)}
              >
                <span>+15s</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={resetRest}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => startRestCountdown(effectiveRestSec)}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Start {effectiveRestSec}s Rest</span>
            </Button>
          )}
        </div>
      </Card>

      <div
        key={activeTab}
        data-nav-dir={tabTransition.dir}
        className={tabTransition.animateCss ? "page-directional-enter" : undefined}
      >
      {/* TAB 1: LIVE WORKOUT LOGGER */}
      {activeTab === "logger" && (
        <div className="space-y-4 sm:space-y-5">
          <Card className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="workout-session-name" className="mb-0">
                  Session Title
                </Label>
                {editingSessionId ? (
                  <StatusTag tone="warning">Editing Logged Session</StatusTag>
                ) : workoutActive ? (
                  <StatusTag tone="success">Active</StatusTag>
                ) : (
                  <StatusTag tone="neutral">Not started</StatusTag>
                )}
              </div>

              {!workoutActive ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setDurationMinDraft(null);
                    startWorkout({
                      workoutName: workoutName.trim() || "Workout Session",
                      blocks,
                    });
                  }}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Start Workout</span>
                </Button>
              ) : (
                <Button
                  variant="danger-ghost"
                  size="sm"
                  onClick={() => setIsDiscardConfirmModalOpen(true)}
                  className="text-[var(--status-danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {editingSessionId ? "Cancel Edit" : "Discard Workout"}
                  </span>
                </Button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <Input
                  id="workout-session-name"
                  value={workoutName}
                  onChange={(e) => setWorkoutName(e.target.value)}
                  placeholder="e.g., Upper Body Strength"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-5 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-muted)] px-3.5 py-2.5 tabular-nums">
                <div>
                  {editingSessionId ? (
                    <>
                      <Label
                        htmlFor="edit-session-duration-min"
                        className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
                      >
                        Duration
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id="edit-session-duration-min"
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          value={
                            durationMinDraft ??
                            String(Math.round((editedDurationSec ?? 0) / 60))
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDurationMinDraft(raw);
                            const trimmed = raw.trim();
                            if (trimmed !== "") {
                              const mins = Number(trimmed);
                              if (Number.isFinite(mins) && mins >= 0) {
                                setEditedDurationSec(Math.round(mins * 60));
                              }
                            }
                          }}
                          onBlur={() => {
                            if (durationMinDraft === null) return;
                            const trimmed = durationMinDraft.trim();
                            if (trimmed === "") {
                              setDurationMinDraft(null);
                              return;
                            }
                            const mins = Number(trimmed);
                            if (Number.isFinite(mins) && mins >= 0) {
                              setEditedDurationSec(Math.round(mins * 60));
                              setDurationMinDraft(null);
                            }
                          }}
                          className="h-9 w-20 px-2 py-1 text-base sm:text-lg font-mono font-black"
                        />
                        <span className="text-xs font-semibold text-[var(--text-secondary)]">
                          min
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                        Duration
                      </div>
                      <div className="text-lg sm:text-xl font-mono font-black text-[var(--text-primary)]">
                        {workoutActive ? <LiveElapsedClockDisplay /> : "00:00"}
                      </div>
                    </>
                  )}
                </div>
                <div className="border-l border-[var(--border-default)] pl-3 sm:pl-5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Volume
                  </div>
                  <div className="text-lg sm:text-xl font-black text-[var(--text-primary)]">
                    {formatDisplayNumber(
                      formatWeightValue(liveStrengthVolumeKg, weightUnit)
                    )}{" "}
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      {weightUnit}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {blocks.length === 0 ? (
            <Card className="border-dashed text-center py-8 space-y-3">
              <Dumbbell
                className="h-8 w-8 mx-auto text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  {workoutActive
                    ? "Workout timer is running"
                    : "Ready to start a workout"}
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  {workoutActive
                    ? "Add your first strength or cardio exercise below, or launch a routine from the Templates tab."
                    : "Start an empty workout, add an exercise below, or launch a routine from the Templates tab."}
                </p>
              </div>
              <div
                className={`grid gap-2.5 pt-1 max-w-md mx-auto w-full ${
                  workoutActive ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                }`}
              >
                {!workoutActive && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      startWorkout({
                        workoutName: workoutName.trim() || "Workout Session",
                      })
                    }
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Start Empty Workout</span>
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={() => setIsAddExerciseModalOpen(true)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Exercise</span>
                </Button>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {blocks.map((block, bIdx) => {
                const ex = exerciseMap.get(block.exercise_id);
                if (!ex) return null;
                const isCardio = ex.tracking_type === "cardio";
                const lastSummary = lastExerciseHistoryMap.get(ex.id);
                const lastSpec = formatLatestExerciseSpec(ex, lastSummary);

                return (
                  <Card key={`${ex.id}-${bIdx}`} className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-default)] pb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-base font-extrabold text-[var(--text-primary)]">
                            {ex.name}
                          </h2>
                          <StatusTag
                            tone={isCardio ? "warning" : "accent"}
                            className="hidden sm:inline-flex"
                          >
                            {ex.muscle_group} ({ex.tracking_type})
                          </StatusTag>
                        </div>

                        <p className="text-xs text-[var(--text-secondary)] mt-1 tabular-nums">
                          {lastSummary && lastSpec ? (
                            <>
                              Last session
                              <span className="hidden sm:inline">
                                {" "}({lastSummary.session_name})
                              </span>
                              : {lastSpec}
                            </>
                          ) : (
                            "No previous session recorded for this exercise"
                          )}
                        </p>
                      </div>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => addSetToBlock(bIdx)}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add Set</span>
                      </Button>
                    </div>

                    <div className="space-y-2.5">
                      {block.sets.map((s, sIdx) => {
                        const canonicalKg = !isCardio
                          ? resolveCanonicalWeightKg({
                              originalWeightKg: s.original_weight_kg,
                              originalDisplayInput: s.original_weight_display,
                              currentInput: s.weight_input,
                              unit: weightUnit,
                            })
                          : 0;
                        const est1RmKg = !isCardio
                          ? calculateEpley1RM(
                              canonicalKg,
                              Number(s.reps_input) || 0
                            )
                          : 0;

                        return (
                          <div
                            key={s.id}
                            className={`grid grid-cols-12 items-end gap-2 rounded-2xl border p-3 transition-colors duration-200 ${
                              s.completed
                                ? "border-[var(--status-success)] bg-[var(--status-success-bg)]/30"
                                : "border-[var(--border-default)] bg-[var(--bg-muted)]"
                            }`}
                          >
                            <div className="col-span-2 sm:col-span-1">
                              <span className="block text-[11px] font-mono font-bold text-[var(--text-secondary)]">
                                SET
                              </span>
                              <span
                                className={`inline-flex h-11 w-full items-center justify-center rounded-xl border font-mono text-sm font-bold tabular-nums transition-colors duration-200 ${
                                  s.completed
                                    ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                                }`}
                              >
                                {String(s.set_number).padStart(2, "0")}
                              </span>
                            </div>

                            {!isCardio ? (
                              <>
                                <div className="col-span-5 sm:col-span-3">
                                  <Label
                                    htmlFor={`weight-${bIdx}-${sIdx}`}
                                    className="text-[11px] mb-1"
                                  >
                                    Weight ({weightUnit})
                                  </Label>
                                  <Input
                                    id={`weight-${bIdx}-${sIdx}`}
                                    type="number"
                                    step="0.5"
                                    className="tabular-nums"
                                    value={s.weight_input}
                                    onChange={(e) =>
                                      updateSetField(bIdx, sIdx, {
                                        weight_input: e.target.value,
                                      })
                                    }
                                  />
                                </div>

                                <div className="col-span-5 sm:col-span-3">
                                  <Label
                                    htmlFor={`reps-${bIdx}-${sIdx}`}
                                    className="text-[11px] mb-1"
                                  >
                                    Reps
                                  </Label>
                                  <Input
                                    id={`reps-${bIdx}-${sIdx}`}
                                    type="number"
                                    className="tabular-nums"
                                    value={s.reps_input}
                                    onChange={(e) =>
                                      updateSetField(bIdx, sIdx, {
                                        reps_input: e.target.value,
                                      })
                                    }
                                  />
                                </div>

                                <div className="hidden sm:block sm:col-span-2 text-xs text-[var(--text-secondary)] pb-2.5 tabular-nums">
                                  <div className="font-semibold">Est. 1RM</div>
                                  <div className="font-mono font-bold text-[var(--text-primary)]">
                                    {formatDisplayNumber(
                                      formatWeightValue(est1RmKg, weightUnit)
                                    )}{" "}
                                    {weightUnit}
                                  </div>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="col-span-5 sm:col-span-4">
                                  <Label
                                    htmlFor={`dur-${bIdx}-${sIdx}`}
                                    className="text-[11px] mb-1"
                                  >
                                    Duration (min)
                                  </Label>
                                  <Input
                                    id={`dur-${bIdx}-${sIdx}`}
                                    type="number"
                                    step="1"
                                    className="tabular-nums"
                                    value={s.duration_input}
                                    onChange={(e) =>
                                      updateSetField(bIdx, sIdx, {
                                        duration_input: e.target.value,
                                      })
                                    }
                                  />
                                </div>

                                <div className="col-span-5 sm:col-span-4">
                                  <Label
                                    htmlFor={`dist-${bIdx}-${sIdx}`}
                                    className="text-[11px] mb-1"
                                  >
                                    Distance ({distUnit})
                                  </Label>
                                  <Input
                                    id={`dist-${bIdx}-${sIdx}`}
                                    type="number"
                                    step="0.1"
                                    className="tabular-nums"
                                    value={s.distance_input}
                                    onChange={(e) =>
                                      updateSetField(bIdx, sIdx, {
                                        distance_input: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </>
                            )}

                            <div className="col-span-12 sm:col-span-3 flex items-center justify-between sm:justify-end gap-1.5 pt-1 sm:pt-0 border-t border-[var(--border-default)] sm:border-t-0">
                              {!isCardio ? (
                                <span className="sm:hidden text-[11px] font-mono text-[var(--text-secondary)] tabular-nums">
                                  Est. 1RM:{" "}
                                  <strong className="text-[var(--text-primary)]">
                                    {formatDisplayNumber(
                                      formatWeightValue(est1RmKg, weightUnit)
                                    )}{" "}
                                    {weightUnit}
                                  </strong>
                                </span>
                              ) : (
                                <span className="sm:hidden" />
                              )}
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant={s.completed ? "primary" : "secondary"}
                                  size="sm"
                                  onClick={() =>
                                    updateSetField(bIdx, sIdx, {
                                      completed: !s.completed,
                                    })
                                  }
                                  aria-pressed={s.completed}
                                  aria-label={
                                    s.completed
                                      ? `${ex.name} set ${s.set_number} logged (click to undo)`
                                      : `Mark ${ex.name} set ${s.set_number} done`
                                  }
                                >
                                  <Check className="h-4 w-4" aria-hidden="true" />
                                  <span>{s.completed ? "Logged" : "Done"}</span>
                                </Button>

                                <Button
                                  variant="danger-ghost"
                                  size="icon"
                                  onClick={() => removeSetFromBlock(bIdx, sIdx)}
                                  aria-label={`Delete ${ex.name} set ${s.set_number}`}
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => setIsAddExerciseModalOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Exercise to Workout</span>
            </Button>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={requestSaveConfirmation}
              disabled={blocks.length === 0 || isSavingSession}
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              <span>
                {editingSessionId
                  ? "Update Logged Session"
                  : "Finish & Save Workout Session"}
              </span>
            </Button>
          </div>

        </div>
      )}

      {/* TAB 2: PAST WORKOUT LOGS */}
      {activeTab === "logs" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Past Workout Logs ({workoutSessions.length})
              </h2>
              <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
                Inspect completed sessions, review strength PRs, edit sets/duration, or delete logs.
              </p>
            </div>
          </div>

          {workoutSessions.length === 0 ? (
            <Card className="border-dashed text-center py-8 space-y-2">
              <Dumbbell
                className="h-8 w-8 mx-auto text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                No workout logs recorded yet
              </h3>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                Complete and save a session in Live Logger to view your past workout logs here.
              </p>
            </Card>
          ) : (
            <Card className="p-0 sm:p-0 overflow-hidden">
              <ul className="divide-y divide-[var(--border-default)]">
                {workoutSessions.map((sess) => {
                  const prSets = sess.sets.filter((s) => s.is_pr);
                  const durLabel = formatSessionDuration(
                    sess.started_at,
                    sess.ended_at
                  );
                  const sessionExerciseNames = Array.from(
                    new Set(
                      sess.sets
                        .map((s) => exerciseMap.get(s.exercise_id)?.name)
                        .filter((n): n is string => Boolean(n))
                    )
                  );
                  return (
                    <li
                      key={sess.id}
                      className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[var(--text-primary)]">
                            {sess.name}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                            ({sess.sets.length} sets{durLabel ? ` | ${durLabel}` : ""})
                          </span>
                          {prSets.length > 0 && (
                            <StatusTag tone="success">
                              <Award className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{prSets.length} Strength PR</span>
                            </StatusTag>
                          )}
                        </div>
                        {sessionExerciseNames.length > 0 && (
                          <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {sessionExerciseNames.join(", ")}
                          </p>
                        )}
                        <p className="text-xs text-[var(--text-secondary)] font-mono mt-0.5">
                          {new Date(sess.started_at).toLocaleString(undefined, {
                            timeZone: profile.timezone,
                          })}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => loadExistingSessionForEdit(sess.id)}
                        >
                          <span>Edit Session</span>
                        </Button>
                        <Button
                          variant="danger-ghost"
                          size="icon"
                          onClick={() => setPendingDeleteSessionId(sess.id)}
                          aria-label={`Delete workout session ${sess.name}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>
      )}

      {/* TAB 3: WORKOUT TEMPLATES */}
      {activeTab === "templates" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Reusable Workout Templates
              </h2>
              <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
                Launch a routine into the live logger or build your own split.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setIsTemplateModalOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Routine Template</span>
            </Button>
          </div>

          {templates.length === 0 ? (
            <Card className="border-dashed text-center py-8 space-y-2">
              <Dumbbell
                className="h-8 w-8 mx-auto text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                No workout templates yet
              </h3>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                Create a custom split above to launch reusable routines into the Live Logger.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {templates.map((tpl) => (
                <Card
                  key={tpl.id}
                  className="space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-[var(--text-primary)]">
                        {tpl.name}
                      </h3>
                      <Button
                        variant="danger-ghost"
                        size="icon"
                        onClick={() => void deleteTemplate(tpl.id)}
                        aria-label={`Delete template ${tpl.name}`}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>

                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      {tpl.exercises.map((te) => {
                        const ex = exerciseMap.get(te.exercise_id);
                        return (
                          <li
                            key={te.id}
                            className="flex items-center justify-between py-1 border-b border-[var(--border-default)] last:border-none"
                          >
                            <span className="font-medium text-[var(--text-primary)]">
                              {ex?.name ?? "Exercise"}
                            </span>
                            <span className="font-mono tabular-nums">
                              {ex?.tracking_type === "cardio"
                                ? "Cardio block"
                                : `${te.target_sets} x ${te.target_reps} (${te.rest_sec}s rest)`}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <Button
                    variant="primary"
                    className="w-full mt-3"
                    onClick={() => loadTemplateIntoLogger(tpl.id, true)}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Start Routine in Logger</span>
                  </Button>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: EXERCISE CATALOG */}
      {activeTab === "catalog" && (
        <div className="space-y-4">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Exercise Library ({filteredCatalog.length} shown)
                </h2>
                <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
                  Pre-seeded strength & cardio movements plus your custom exercises.
                </p>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsCustomExerciseModalOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>New Custom Exercise</span>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="catalog-search">Search by Name or Equipment</Label>
                <div className="relative">
                  <Input
                    id="catalog-search"
                    placeholder="Search Bench, Cable, Cardio..."
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="catalog-muscle">Filter by Muscle Group</Label>
                <Select
                  id="catalog-muscle"
                  value={catalogMuscleFilter}
                  onChange={(e) =>
                    setCatalogMuscleFilter(
                      e.target.value as MuscleGroup | "All"
                    )
                  }
                >
                  <option value="All">All Muscle Groups</option>
                  {MUSCLE_GROUPS.map((mg) => (
                    <option key={mg} value={mg}>
                      {mg}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCatalog.map((ex) => {
              const lastSpec = formatLatestExerciseSpec(
                ex,
                lastExerciseHistoryMap.get(ex.id)
              );
              return (
              <Card
                key={ex.id}
                className="flex flex-col justify-between gap-3 p-4 hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      {ex.name}
                    </h3>
                    {ex.is_custom && (
                      <StatusTag tone="accent">Custom</StatusTag>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {ex.muscle_group} | {ex.equipment} |{" "}
                    <span className="uppercase font-mono">
                      {ex.tracking_type}
                    </span>
                  </p>
                  {lastSpec && (
                    <p className="text-[11px] font-mono text-[var(--accent-text)] mt-1 tabular-nums">
                      Last: {lastSpec}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-default)]">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => {
                      addExerciseToWorkout(ex.id);
                      switchGymTab("logger");
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add to Active Workout</span>
                  </Button>

                  {ex.is_custom && (
                    <Button
                      variant="danger-ghost"
                      size="icon"
                      onClick={async () => {
                        const res = await deleteCustomExercise(ex.id);
                        if (!res.ok && res.error) {
                          setFeedback({ tone: "error", text: res.error });
                        }
                      }}
                      aria-label={`Delete custom exercise ${ex.name}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </Card>
              );
            })}
          </div>
        </div>
      )}
      </div>

      {/* Modal A: Add Exercise to Active Workout */}
      <ModalDialog
        isOpen={isAddExerciseModalOpen}
        onClose={() => setIsAddExerciseModalOpen(false)}
        title="Add Exercise to Active Session"
        description="Select a strength or cardio movement from the library."
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Search
              className="h-4 w-4 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <Input
              aria-label="Filter exercises to add"
              placeholder="Filter exercises..."
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
            />
          </div>

          <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-2xl">
            {filteredCatalog.map((ex) => {
              const lastSpec = formatLatestExerciseSpec(
                ex,
                lastExerciseHistoryMap.get(ex.id)
              );
              return (
              <li
                key={ex.id}
                className="p-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-muted)] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {ex.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                    {ex.muscle_group} ({ex.equipment})
                    {lastSpec ? ` | Last: ${lastSpec}` : ""}
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => addExerciseToWorkout(ex.id)}
                >
                  <span>Select</span>
                </Button>
              </li>
              );
            })}
          </ul>
        </div>
      </ModalDialog>

      {/* Modal B: Create Custom Exercise */}
      <ModalDialog
        isOpen={isCustomExerciseModalOpen}
        onClose={() => setIsCustomExerciseModalOpen(false)}
        title="Create Custom Exercise"
        description="Custom exercises are private to your account under RLS (is_custom = true)."
      >
        <form onSubmit={handleCreateCustomExercise} className="space-y-4">
          <div>
            <Label htmlFor="custom-ex-name">Exercise Name</Label>
            <Input
              id="custom-ex-name"
              placeholder="e.g., Pendlay Barbell Row"
              value={customExName}
              onChange={(e) => setCustomExName(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label htmlFor="custom-ex-muscle">Muscle Group</Label>
              <Select
                id="custom-ex-muscle"
                value={customExMuscle}
                onChange={(e) =>
                  setCustomExMuscle(e.target.value as MuscleGroup)
                }
              >
                {MUSCLE_GROUPS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="custom-ex-equip">Equipment</Label>
              <Input
                id="custom-ex-equip"
                value={customExEquipment}
                onChange={(e) => setCustomExEquipment(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="custom-ex-type">Tracking Type</Label>
              <Select
                id="custom-ex-type"
                value={customExType}
                onChange={(e) =>
                  setCustomExType(e.target.value as TrackingType)
                }
              >
                <option value="strength">Strength (Weight x Reps)</option>
                <option value="cardio">Cardio (Duration & Distance)</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setIsCustomExerciseModalOpen(false)}
            >
              <span>Cancel</span>
            </Button>
            <Button type="submit" variant="primary" className="w-full">
              <span>Save Custom Exercise</span>
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal C: Create Workout Template */}
      <ModalDialog
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        title="Create Workout Routine Template"
        description="Save a reusable routine for Push, Pull, Legs, or Upper/Lower days."
      >
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div>
            <Label htmlFor="new-tpl-name">Routine Name</Label>
            <Input
              id="new-tpl-name"
              placeholder="e.g., Upper Body Hypertrophy"
              value={newTplName}
              onChange={(e) => setNewTplName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2.5">
            {newTplItems.map((item, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-end rounded-2xl border border-[var(--border-default)] bg-[var(--bg-muted)] p-3"
              >
                <div className="col-span-12 sm:col-span-6">
                  <Label htmlFor={`tpl-ex-${idx}`}>Exercise</Label>
                  <Select
                    id={`tpl-ex-${idx}`}
                    value={item.exercise_id}
                    onChange={(e) =>
                      setNewTplItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, exercise_id: e.target.value }
                            : row
                        )
                      )
                    }
                  >
                    {exercises.map((ex) => (
                      <option
                        key={ex.id}
                        value={ex.id}
                        data-subtitle={`${ex.muscle_group} (${ex.equipment})`}
                      >
                        {ex.name}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <Label htmlFor={`tpl-sets-${idx}`}>Sets</Label>
                  <Input
                    id={`tpl-sets-${idx}`}
                    type="number"
                    min={1}
                    max={20}
                    value={item.target_sets}
                    onChange={(e) =>
                      setNewTplItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                target_sets: e.target.value,
                              }
                            : row
                        )
                      )
                    }
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <Label htmlFor={`tpl-reps-${idx}`}>Reps</Label>
                  <Input
                    id={`tpl-reps-${idx}`}
                    type="number"
                    min={1}
                    max={200}
                    value={item.target_reps}
                    onChange={(e) =>
                      setNewTplItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                target_reps: e.target.value,
                              }
                            : row
                        )
                      )
                    }
                  />
                </div>

                <div className="col-span-4 sm:col-span-2 flex justify-end">
                  <Button
                    variant="danger-ghost"
                    size="icon"
                    onClick={() =>
                      setNewTplItems((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    disabled={newTplItems.length <= 1}
                    aria-label="Remove exercise from routine"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() =>
                setNewTplItems((prev) => [
                  ...prev,
                  {
                    exercise_id: exercises[0]?.id ?? "",
                    target_sets: "3",
                    target_reps: "10",
                    rest_sec: 90,
                  },
                ])
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Exercise Row</span>
            </Button>

            <div className="grid grid-cols-2 gap-2.5 w-full">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setIsTemplateModalOpen(false)}
              >
                <span>Cancel</span>
              </Button>
              <Button type="submit" variant="primary" className="w-full">
                <span>Save Routine</span>
              </Button>
            </div>
          </div>
        </form>
      </ModalDialog>

      {/* Modal D: Confirm Finish / Update Workout Session */}
      <ModalDialog
        isOpen={isSaveConfirmModalOpen}
        onClose={() => {
          if (!isSavingSession) {
            setIsSaveConfirmModalOpen(false);
          }
        }}
        title={
          editingSessionId ? "Confirm Session Update" : "Confirm Finish & Save"
        }
        description={
          editingSessionId
            ? "Review the updated session summary before saving changes to your log."
            : "Review your workout summary before saving and ending this session."
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-muted)] p-3.5 space-y-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Workout
              </div>
              <div className="text-base font-extrabold text-[var(--text-primary)]">
                {workoutName.trim() || "Workout Session"}
              </div>
              {editingSessionId && workoutStartedAt && (
                <div className="text-xs font-mono text-[var(--text-secondary)] mt-0.5">
                  Logged{" "}
                  {new Date(workoutStartedAt).toLocaleString(undefined, {
                    timeZone: profile.timezone,
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--border-default)] tabular-nums">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Duration
                </div>
                <div className="text-sm font-mono font-bold text-[var(--text-primary)]">
                  {editingSessionId ? (
                    <>
                      {Math.round((editedDurationSec ?? 0) / 60)} min (
                      <LiveElapsedClockDisplay />)
                    </>
                  ) : (
                    <LiveElapsedClockDisplay />
                  )}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Volume
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {formatDisplayNumber(
                    formatWeightValue(liveStrengthVolumeKg, weightUnit)
                  )}{" "}
                  {weightUnit}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Completed Sets
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {completedSetsCount} / {totalSetsCount} sets
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Exercises
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)]">
                  {blocks.length}
                </div>
              </div>
            </div>
          </div>

          {totalSetsCount > completedSetsCount && (
            <div className="rounded-2xl border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-warning)]">
              {totalSetsCount - completedSetsCount} unchecked{" "}
              {totalSetsCount - completedSetsCount === 1 ? "set" : "sets"} will
              not be saved.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={isSavingSession}
              onClick={() => setIsSaveConfirmModalOpen(false)}
            >
              <span>Cancel</span>
            </Button>
            <Button
              type="button"
              variant="primary"
              className="w-full"
              disabled={isSavingSession}
              onClick={() => void confirmAndSaveWorkout()}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>
                {isSavingSession
                  ? "Saving..."
                  : editingSessionId
                    ? "Confirm & Update Session"
                    : "Confirm & Save Workout"}
              </span>
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Modal E: Confirm Discard Workout / Cancel Edit */}
      <DiscardWorkoutConfirmModal
        isOpen={isDiscardConfirmModalOpen}
        onClose={() => setIsDiscardConfirmModalOpen(false)}
        onConfirm={() => {
          setIsDiscardConfirmModalOpen(false);
          setDurationMinDraft(null);
          setIsSaveConfirmModalOpen(false);
          endWorkout();
        }}
        editingSessionId={editingSessionId}
        workoutName={workoutName}
        completedSetsCount={completedSetsCount}
        totalSetsCount={totalSetsCount}
      />

      {/* Modal F: Confirm Delete Past Workout Log */}
      {(() => {
        const targetSession = pendingDeleteSessionId
          ? workoutSessions.find((s) => s.id === pendingDeleteSessionId) ?? null
          : null;
        return (
          <ConfirmDialog
            isOpen={Boolean(pendingDeleteSessionId)}
            onClose={() => setPendingDeleteSessionId(null)}
            onConfirm={async () => {
              if (!pendingDeleteSessionId) return;
              const idToDelete = pendingDeleteSessionId;
              setPendingDeleteSessionId(null);
              await deleteWorkoutSession(idToDelete);
              setFeedback({
                tone: "success",
                text: `Deleted workout log "${targetSession?.name ?? "Session"}".`,
              });
            }}
            title="Delete Workout Log?"
            message={
              targetSession
                ? `Permanently delete "${targetSession.name}" (${targetSession.sets.length} sets)? This action cannot be undone.`
                : "Permanently delete this workout log? This action cannot be undone."
            }
            confirmLabel="Delete Log"
            cancelLabel="Keep Log"
            tone="danger"
          />
        );
      })()}

      {/* Modal G: Confirm Replace Active Workout */}
      <ConfirmDialog
        isOpen={Boolean(pendingReplaceConfirm)}
        onClose={() => setPendingReplaceConfirm(null)}
        onConfirm={() => {
          const action = pendingReplaceConfirm;
          setPendingReplaceConfirm(null);
          action?.onConfirm();
        }}
        title={pendingReplaceConfirm?.title ?? "Replace Active Workout?"}
        message={pendingReplaceConfirm?.message ?? ""}
        confirmLabel={pendingReplaceConfirm?.confirmLabel ?? "Replace"}
        cancelLabel="Keep Current"
        tone="danger"
      />
    </div>
  );
}
