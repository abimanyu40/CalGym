"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Dumbbell, Play, Plus, Trash2, Check } from "lucide-react";
import {
  Button,
  Card,
  ConfirmDialog,
  FeedbackBanner,
  Input,
  Label,
  ModalDialog,
  startDirectionalViewTransition,
  StatusTag,
  type NavDirection,
} from "@/components/ui/primitives";
import {
  AddExerciseModal,
  CreateTemplateModal,
  CustomExerciseModal,
} from "@/components/gym/gym-modals";
import { GymLogsTab } from "@/components/gym/gym-logs-tab";
import { GymTemplatesTab } from "@/components/gym/gym-templates-tab";
import { GymCatalogTab } from "@/components/gym/gym-catalog-tab";
import { GymRestTimerCard } from "@/components/gym/gym-rest-timer";
import { makeId, useCalGym } from "@/lib/store";
import type { MuscleGroup } from "@/data/seed-exercises";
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
  groupSessionSetRowsIntoBlocks,
  useActiveWorkout,
  useActiveWorkoutClock,
  type DraftExerciseBlock,
  type DraftSetRow,
} from "@/lib/active-workout";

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

const GYM_TAB_ORDER = ["logger", "logs", "templates", "catalog"] as const;
type GymTab = (typeof GYM_TAB_ORDER)[number];

export default function GymPage() {
  const {
    profile,
    exercises,
    templates,
    workoutSessions,
    historicalLastByExercise,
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

  const [restOverrideSec, setRestOverrideSec] = useState<number | null>(null);
  const [durationMinDraft, setDurationMinDraft] = useState<string | null>(null);
  const [isDeletingSession, setIsDeletingSession] = useState(false);
  const [isDeletingTemplate, setIsDeletingTemplate] = useState(false);
  const restSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRestFlushRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (restSyncTimerRef.current) {
        clearTimeout(restSyncTimerRef.current);
      }
      if (pendingRestFlushRef.current !== null) {
        void updateProfile({ default_rest_sec: pendingRestFlushRef.current });
      }
    };
  }, [updateProfile]);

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
  const [pendingDeleteTemplateId, setPendingDeleteTemplateId] = useState<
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

  const exerciseMap = useMemo(() => {
    const map = new Map<string, (typeof exercises)[number]>();
    for (const ex of exercises) {
      map.set(ex.id, ex);
    }
    return map;
  }, [exercises]);

  // Last finished workout per exercise (backed by all-time baseline RPC when older than 90 days)
  const lastExerciseHistoryMap = useMemo(
    () =>
      buildLastExerciseSetsMap(
        workoutSessions,
        editingSessionId,
        historicalLastByExercise
      ),
    [workoutSessions, editingSessionId, historicalLastByExercise]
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

  const effectiveRestSec = restOverrideSec ?? profile.default_rest_sec;

  const applyCustomRestSeconds = (rawSeconds: number) => {
    const clamped = Math.min(600, Math.max(15, Math.round(rawSeconds || 90)));
    setRestOverrideSec(clamped);
    setBlocks((prev) =>
      prev.map((b) => ({
        ...b,
        rest_sec: clamped,
        sets: b.sets.map((s) => ({ ...s, rest_sec: clamped })),
      }))
    );
    pendingRestFlushRef.current = clamped;
    if (restSyncTimerRef.current) {
      clearTimeout(restSyncTimerRef.current);
    }
    restSyncTimerRef.current = setTimeout(() => {
      pendingRestFlushRef.current = null;
      restSyncTimerRef.current = null;
      void updateProfile({ default_rest_sec: clamped });
      setRestOverrideSec(null);
    }, 400);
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
    const draftRows: DraftSetRow[] = sess.sets.map((s) => {
      const wDisp =
        s.weight_kg !== null && s.weight_kg !== undefined
          ? formatDisplayNumber(formatWeightValue(s.weight_kg, weightUnit))
          : "";
      const dDisp =
        s.distance_km !== null && s.distance_km !== undefined
          ? formatDisplayNumber(formatDistanceValue(s.distance_km, distUnit))
          : "";

      return {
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
    });

    const nextBlocks = groupSessionSetRowsIntoBlocks(
      draftRows,
      profile.default_rest_sec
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
      if (!trimmed || !Number.isFinite(mins) || mins < 0 || mins > 1440) {
        return {
          ok: false,
          error: "Workout duration (min) must be between 0 and 1,440.",
        };
      }
      return { ok: true, durationSec: Math.round(mins * 60) };
    }
    return {
      ok: true,
      durationSec: Math.min(1440 * 60, Math.max(0, editedDurationSec ?? 0)),
    };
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
          const trimmedWeight = s.weight_input.trim();
          const rawWeight = trimmedWeight === "" ? 0 : Number(trimmedWeight);
          if (!Number.isFinite(rawWeight) || rawWeight < 0) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} weight must be 0 or greater.`,
            };
          }
          const weightKg = resolveCanonicalWeightKg({
            originalWeightKg: s.original_weight_kg,
            originalDisplayInput: s.original_weight_display,
            currentInput: s.weight_input,
            unit: weightUnit,
          });
          if (weightKg < 0 || weightKg > 1500) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} weight must be between 0 and 1,500 kg.`,
            };
          }
          const rawReps = Number(s.reps_input.trim());
          const reps = Math.round(rawReps);
          if (!Number.isFinite(rawReps) || reps <= 0 || reps > 1000) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} requires reps between 1 and 1,000.`,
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
          const trimmedDur = s.duration_input.trim();
          const rawDuration = trimmedDur === "" ? 0 : Number(trimmedDur);
          if (!Number.isFinite(rawDuration) || rawDuration < 0 || rawDuration > 1440) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} duration must be between 0 and 1,440 minutes.`,
            };
          }
          const trimmedDist = s.distance_input.trim();
          const rawDistance = trimmedDist === "" ? 0 : Number(trimmedDist);
          if (!Number.isFinite(rawDistance) || rawDistance < 0) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} distance must be 0 or greater.`,
            };
          }
          const durationMin = rawDuration;
          const distanceKm = resolveCanonicalDistanceKm({
            originalDistanceKm: s.original_distance_km,
            originalDisplayInput: s.original_distance_display,
            currentInput: s.distance_input,
            unit: distUnit,
          });
          if (distanceKm > 500) {
            return {
              ok: false,
              error: `${ex.name} Set #${s.set_number} distance must be 500 km or less.`,
            };
          }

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
    } catch (err) {
      setIsSaveConfirmModalOpen(false);
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not save workout to the database. Your active workout draft is still preserved.",
      });
    } finally {
      setIsSavingSession(false);
    }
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
        <FeedbackBanner
          tone={feedback.tone}
          text={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Built-in Rest Timer Control Bar (Always accessible with Pause button and customizable rest time) */}
      <GymRestTimerCard
        effectiveRestSec={effectiveRestSec}
        restRunning={restRunning}
        restHasRemaining={restHasRemaining}
        onCommitRestSec={applyCustomRestSeconds}
        onStartRest={startRestCountdown}
        onToggleRest={toggleRest}
        onAdjustRest={adjustRest}
        onResetRest={resetRest}
      />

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
                                    min={0}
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
                                    min={1}
                                    max={1000}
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
                                    min={0}
                                    max={1440}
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
                                    min={0}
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
        <GymLogsTab
          workoutSessions={workoutSessions}
          exerciseMap={exerciseMap}
          timezone={profile.timezone}
          onEditSession={loadExistingSessionForEdit}
          onRequestDeleteSession={(id) => setPendingDeleteSessionId(id)}
        />
      )}

      {/* TAB 3: WORKOUT TEMPLATES */}
      {activeTab === "templates" && (
        <GymTemplatesTab
          templates={templates}
          exerciseMap={exerciseMap}
          onOpenCreateTemplate={() => setIsTemplateModalOpen(true)}
          onRequestDeleteTemplate={(id) => setPendingDeleteTemplateId(id)}
          onStartTemplate={(id) => loadTemplateIntoLogger(id, true)}
        />
      )}

      {/* TAB 4: EXERCISE CATALOG */}
      {activeTab === "catalog" && (
        <GymCatalogTab
          filteredCatalog={filteredCatalog}
          catalogSearch={catalogSearch}
          onChangeSearch={setCatalogSearch}
          catalogMuscleFilter={catalogMuscleFilter}
          onChangeMuscleFilter={setCatalogMuscleFilter}
          lastExerciseHistoryMap={lastExerciseHistoryMap}
          formatLatestSpec={formatLatestExerciseSpec}
          onOpenCustomExercise={() => setIsCustomExerciseModalOpen(true)}
          onAddExercise={(id) => {
            addExerciseToWorkout(id);
            switchGymTab("logger");
          }}
          onDeleteCustomExercise={async (id) => {
            const res = await deleteCustomExercise(id);
            if (!res.ok && res.error) {
              setFeedback({ tone: "error", text: res.error });
            }
          }}
        />
      )}
      </div>

      {/* Modal A: Add Exercise to Active Workout */}
      <AddExerciseModal
        isOpen={isAddExerciseModalOpen}
        onClose={() => setIsAddExerciseModalOpen(false)}
        exercises={exercises}
        formatLatestSpec={(ex) =>
          formatLatestExerciseSpec(ex, lastExerciseHistoryMap.get(ex.id))
        }
        onSelect={addExerciseToWorkout}
      />

      {/* Modal B: Create Custom Exercise */}
      <CustomExerciseModal
        isOpen={isCustomExerciseModalOpen}
        onClose={() => setIsCustomExerciseModalOpen(false)}
        onCreate={async (input) => {
          const created = await addCustomExercise(input);
          setIsCustomExerciseModalOpen(false);
          setFeedback({
            tone: "success",
            text: `Added custom ${created.tracking_type} exercise "${created.name}".`,
          });
        }}
      />

      {/* Modal C: Create Workout Template */}
      <CreateTemplateModal
        isOpen={isTemplateModalOpen}
        onClose={() => setIsTemplateModalOpen(false)}
        exercises={exercises}
        onCreate={async (input) => {
          await createTemplate(input);
          setIsTemplateModalOpen(false);
          setFeedback({
            tone: "success",
            text: `Created workout routine template "${input.name}".`,
          });
        }}
      />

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
            isBusy={isDeletingSession}
            onConfirm={async () => {
              if (!pendingDeleteSessionId || isDeletingSession) return;
              const idToDelete = pendingDeleteSessionId;
              setIsDeletingSession(true);
              try {
                await deleteWorkoutSession(idToDelete);
                setPendingDeleteSessionId(null);
                setFeedback({
                  tone: "success",
                  text: `Deleted workout log "${targetSession?.name ?? "Session"}".`,
                });
              } catch (err) {
                setPendingDeleteSessionId(null);
                setFeedback({
                  tone: "error",
                  text:
                    err instanceof Error
                      ? err.message
                      : "Could not delete workout log.",
                });
              } finally {
                setIsDeletingSession(false);
              }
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

      {/* Modal G: Confirm Delete Workout Template */}
      {(() => {
        const targetTemplate = pendingDeleteTemplateId
          ? templates.find((t) => t.id === pendingDeleteTemplateId) ?? null
          : null;
        return (
          <ConfirmDialog
            isOpen={Boolean(pendingDeleteTemplateId)}
            onClose={() => setPendingDeleteTemplateId(null)}
            isBusy={isDeletingTemplate}
            onConfirm={async () => {
              if (!pendingDeleteTemplateId || isDeletingTemplate) return;
              const idToDelete = pendingDeleteTemplateId;
              setIsDeletingTemplate(true);
              try {
                await deleteTemplate(idToDelete);
                setPendingDeleteTemplateId(null);
                setFeedback({
                  tone: "success",
                  text: `Deleted workout template "${targetTemplate?.name ?? "Routine"}".`,
                });
              } catch (err) {
                setPendingDeleteTemplateId(null);
                setFeedback({
                  tone: "error",
                  text:
                    err instanceof Error
                      ? err.message
                      : "Could not delete workout template.",
                });
              } finally {
                setIsDeletingTemplate(false);
              }
            }}
            title="Delete Workout Template?"
            message={
              targetTemplate
                ? `Remove "${targetTemplate.name}" (${targetTemplate.exercises.length} exercises)? Existing past workout logs will be kept.`
                : "Remove this workout template?"
            }
            confirmLabel="Delete Template"
            cancelLabel="Keep Template"
            tone="danger"
          />
        );
      })()}

      {/* Modal H: Confirm Replace Active Workout */}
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
