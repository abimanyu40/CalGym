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
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import {
  Button,
  Card,
  Input,
  Label,
  ModalDialog,
  Select,
  StatusTag,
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
  calculateEpley1RM,
  calculateSessionStrengthVolumeKg,
} from "@/lib/fitness";
import {
  formatClock,
  useActiveWorkout,
  type DraftExerciseBlock,
  type DraftSetRow,
} from "@/lib/active-workout";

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

  const [activeTab, setActiveTab] = useState<
    "logger" | "templates" | "catalog"
  >("logger");

  // Active workout draft + timers live in a shared provider so they survive
  // tab switches and app restarts.
  const {
    active: workoutActive,
    editingSessionId,
    activeTemplateId,
    workoutName,
    setWorkoutName,
    workoutStartedAt,
    workoutNotes,
    blocks,
    setBlocks,
    startWorkout,
    endWorkout,
    elapsedSec,
    restRemainingSec,
    restRunning,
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

  // Modals
  const [isAddExerciseModalOpen, setIsAddExerciseModalOpen] = useState(false);
  const [isCustomExerciseModalOpen, setIsCustomExerciseModalOpen] =
    useState(false);
  const [isTemplateModalOpen, setIsTemplateModalOpen] = useState(false);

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

  // New Template form state
  const [newTplName, setNewTplName] = useState("");
  const [newTplItems, setNewTplItems] = useState<
    Array<{
      exercise_id: string;
      target_sets: number;
      target_reps: number;
      rest_sec: number;
    }>
  >([
    {
      exercise_id: "10000000-0000-4000-8000-000000000001",
      target_sets: 3,
      target_reps: 8,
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

  // Last session lookup per exercise_id
  const lastSessionSetByExercise = useMemo(() => {
    const map = new Map<
      string,
      {
        weight_kg: number | null;
        reps: number | null;
        duration_min: number | null;
        distance_km: number | null;
        session_name: string;
      }
    >();

    for (const sess of workoutSessions) {
      if (sess.id === editingSessionId) continue;
      for (const s of sess.sets) {
        if (!s.completed) continue;
        if (!map.has(s.exercise_id)) {
          map.set(s.exercise_id, {
            weight_kg: s.weight_kg,
            reps: s.reps,
            duration_min: s.duration_min,
            distance_km: s.distance_km,
            session_name: sess.name,
          });
        }
      }
    }
    return map;
  }, [workoutSessions, editingSessionId]);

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

  const loadTemplateIntoLogger = (
    templateId: string,
    switchTab: boolean = true
  ) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) return;
    if (
      workoutActive &&
      blocks.length > 0 &&
      !window.confirm(`Replace your current workout with "${tpl.name}"?`)
    ) {
      return;
    }

    const nextBlocks: DraftExerciseBlock[] = tpl.exercises.map((te) => {
      const ex = exerciseMap.get(te.exercise_id);
      const isCardio = ex?.tracking_type === "cardio";
      const last = lastSessionSetByExercise.get(te.exercise_id);

      const defaultWeightKg = last?.weight_kg ?? 40;
      const defaultWeightStr = formatDisplayNumber(
        formatWeightValue(defaultWeightKg, weightUnit)
      );
      const defaultDistKm = last?.distance_km ?? 3;
      const defaultDistStr = formatDisplayNumber(
        formatDistanceValue(defaultDistKm, distUnit)
      );

      const sets: DraftSetRow[] = Array.from({
        length: isCardio ? 1 : te.target_sets,
      }).map((_, idx) => ({
        id: makeId(),
        exercise_id: te.exercise_id,
        set_number: idx + 1,
        original_weight_kg: last?.weight_kg ?? null,
        original_weight_display: last?.weight_kg ? defaultWeightStr : "",
        weight_input: isCardio ? "" : defaultWeightStr,
        reps_input: isCardio ? "" : String(te.target_reps),
        duration_input: isCardio ? String(last?.duration_min ?? 20) : "",
        original_distance_km: last?.distance_km ?? null,
        original_distance_display: last?.distance_km ? defaultDistStr : "",
        distance_input: isCardio ? defaultDistStr : "",
        completed: false,
        rest_sec: effectiveRestSec,
      }));

      return {
        exercise_id: te.exercise_id,
        rest_sec: effectiveRestSec,
        sets,
      };
    });

    startWorkout({
      activeTemplateId: tpl.id,
      workoutName: tpl.name,
      blocks: nextBlocks,
    });
    if (switchTab) {
      setActiveTab("logger");
    }
  };

  const loadExistingSessionForEdit = (sessionId: string) => {
    const sess = workoutSessions.find((s) => s.id === sessionId);
    if (!sess) return;
    if (
      workoutActive &&
      blocks.length > 0 &&
      !window.confirm(`Discard your current workout and edit "${sess.name}"?`)
    ) {
      return;
    }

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

    startWorkout({
      editingSessionId: sess.id,
      activeTemplateId: sess.template_id,
      workoutName: sess.name,
      workoutStartedAt: sess.started_at,
      workoutNotes: sess.notes ?? "",
      blocks: nextBlocks,
    });
    setActiveTab("logger");
  };

  const addExerciseToWorkout = (exerciseId: string) => {
    const ex = exerciseMap.get(exerciseId);
    if (!ex) return;

    const isCardio = ex.tracking_type === "cardio";
    const newRow: DraftSetRow = {
      id: makeId(),
      exercise_id: ex.id,
      set_number: 1,
      original_weight_kg: null,
      original_weight_display: "",
      weight_input: isCardio ? "" : "40",
      reps_input: isCardio ? "" : "10",
      duration_input: isCardio ? "20" : "",
      original_distance_km: null,
      original_distance_display: "",
      distance_input: isCardio ? "3.0" : "",
      completed: false,
      rest_sec: effectiveRestSec,
    };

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
        const nextSetNumber = b.sets.length + 1;
        return {
          ...b,
          sets: [
            ...b.sets,
            {
              id: makeId(),
              exercise_id: b.exercise_id,
              set_number: nextSetNumber,
              original_weight_kg: lastSet?.original_weight_kg ?? null,
              original_weight_display: lastSet?.original_weight_display ?? "",
              weight_input: lastSet?.weight_input ?? "40",
              reps_input: lastSet?.reps_input ?? "10",
              duration_input: lastSet?.duration_input ?? "20",
              original_distance_km: lastSet?.original_distance_km ?? null,
              original_distance_display:
                lastSet?.original_distance_display ?? "",
              distance_input: lastSet?.distance_input ?? "3.0",
              completed: false,
              rest_sec: b.rest_sec,
            },
          ],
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

  const handleSaveWorkout = async () => {
    setFeedback(null);

    const flatSets: Array<{
      id: string;
      exercise_id: string;
      set_number: number;
      weight_kg: number | null;
      reps: number | null;
      duration_min: number | null;
      distance_km: number | null;
      completed: boolean;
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
            setFeedback({
              tone: "error",
              text: `${ex.name} Set #${s.set_number} requires reps greater than 0.`,
            });
            return;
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
            setFeedback({
              tone: "error",
              text: `${ex.name} requires duration (min) or distance (${distUnit}) greater than 0.`,
            });
            return;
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
          });
        }
      }
    }

    if (flatSets.length === 0) {
      setFeedback({
        tone: "error",
        text: "Complete at least one set before saving the workout session.",
      });
      return;
    }

    const saved = await saveWorkoutSession({
      id: editingSessionId ?? undefined,
      template_id: activeTemplateId,
      name: workoutName.trim() || "Workout Session",
      started_at: workoutStartedAt || new Date().toISOString(),
      ended_at: new Date().toISOString(),
      notes: workoutNotes.trim() || null,
      sets: flatSets,
    });

    const prCount = saved.sets.filter((s) => s.is_pr).length;
    endWorkout();
    setFeedback({
      tone: "success",
      text: `Saved "${saved.name}" (${saved.sets.length} completed sets${
        prCount > 0 ? `, ${prCount} new strength PR!` : ""
      }).`,
    });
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
      exercises: newTplItems,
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

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-[var(--border-default)] pb-3 sm:pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Gym & Workout Logbook
          </h1>
          <p className="hidden sm:block text-xs sm:text-sm text-[var(--text-secondary)]">
            Full-precision {weightUnit}/{distUnit} storage with Epley 1RM and strength PR tracking.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Gym tracker sections"
          className="grid grid-cols-3 gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "logger"}
            onClick={() => setActiveTab("logger")}
            className={`min-h-[44px] rounded px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === "logger"
                ? "bg-[var(--accent-primary)] text-white"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            }`}
          >
            Live Logger
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "templates"}
            onClick={() => setActiveTab("templates")}
            className={`min-h-[44px] rounded px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === "templates"
                ? "bg-[var(--accent-primary)] text-white"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            }`}
          >
            Templates ({templates.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "catalog"}
            onClick={() => setActiveTab("catalog")}
            className={`min-h-[44px] rounded px-3 py-1.5 text-xs font-bold transition-colors ${
              activeTab === "catalog"
                ? "bg-[var(--accent-primary)] text-white"
                : "text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            }`}
          >
            Exercises ({exercises.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`rounded-md border p-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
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
            className="text-xs underline font-semibold px-2 py-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Built-in Rest Timer Control Bar (Always accessible with Pause button and customizable rest time) */}
      <Card className="border-[var(--border-strong)] bg-[var(--bg-muted)] p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-md bg-[var(--accent-primary)] text-white flex items-center justify-center shrink-0">
              <Timer className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Rest Timer
              </div>
              <div className="text-xl font-mono font-black text-[var(--text-primary)] tabular-nums">
                {formatTimer(restRemainingSec)}
                <span className="ml-2 text-xs font-sans font-normal text-[var(--text-secondary)]">
                  {restRunning
                    ? "Running"
                    : restRemainingSec > 0
                      ? "Paused"
                      : `Target ${effectiveRestSec}s`}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Rest duration presets"
              className="flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"
            >
              {[60, 90, 120, 180].map((presetSec) => {
                const isSelected = effectiveRestSec === presetSec;
                return (
                  <button
                    key={presetSec}
                    type="button"
                    onClick={() => applyCustomRestSeconds(presetSec, true)}
                    className={`rounded px-2.5 py-1.5 text-xs font-bold transition-colors ${
                      isSelected
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {presetSec}s
                  </button>
                );
              })}
              <div className="flex items-center gap-1.5 pl-1.5 border-l border-[var(--border-default)]">
                <div className="inline-flex items-stretch rounded-md border border-[var(--border-strong)] bg-[var(--bg-muted)] overflow-hidden focus-within:ring-2 focus-within:ring-[var(--focus-ring)]">
                  <input
                    type="number"
                    min={15}
                    max={600}
                    step={5}
                    aria-label="Custom rest duration in seconds"
                    value={customRestDraft ?? String(profile.default_rest_sec)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomRestDraft(val);
                      const parsed = Number(val);
                      if (val.trim() !== "" && Number.isFinite(parsed) && parsed >= 15) {
                        applyCustomRestSeconds(parsed, false);
                      }
                    }}
                    onBlur={() => {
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
                    className="w-14 bg-transparent pl-2.5 pr-1 py-1 text-xs font-bold text-[var(--text-primary)] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <div className="flex flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)]">
                    <button
                      type="button"
                      aria-label="Increase rest time by 5 seconds"
                      onClick={() => stepCustomRestSeconds(5)}
                      className="flex h-3.5 w-6 items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--accent-primary)] hover:text-white active:opacity-80 transition-colors"
                    >
                      <ChevronUp className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Decrease rest time by 5 seconds"
                      onClick={() => stepCustomRestSeconds(-5)}
                      className="flex h-3.5 w-6 items-center justify-center border-t border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--accent-primary)] hover:text-white active:opacity-80 transition-colors"
                    >
                      <ChevronDown className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <span className="pr-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  sec
                </span>
              </div>
            </div>

            {restRemainingSec > 0 ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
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
                  onClick={() => adjustRest(-15)}
                >
                  <span>-15s</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => adjustRest(15)}
                >
                  <span>+15s</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetRest}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => startRestCountdown(effectiveRestSec)}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start {effectiveRestSec}s Rest</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* TAB 1: LIVE WORKOUT LOGGER */}
      {activeTab === "logger" && (
        <div className="space-y-4 sm:space-y-5">
          <Card className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="flex items-center gap-2 mb-1.5">
                  <Label htmlFor="workout-session-name" className="mb-0">
                    Session Title
                  </Label>
                  {workoutActive ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--status-success-bg)] border border-[var(--status-success)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-success)]">
                      <span
                        className="h-2 w-2 rounded-full bg-[var(--status-success)] animate-pulse"
                        aria-hidden="true"
                      />
                      <span>Active</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-[var(--bg-muted)] border border-[var(--border-default)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      Not started
                    </span>
                  )}
                </div>
                <Input
                  id="workout-session-name"
                  value={workoutName}
                  onChange={(e) => setWorkoutName(e.target.value)}
                  placeholder="e.g., Upper Body Strength"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:items-center gap-3 sm:gap-5 rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] px-3.5 py-2.5 tabular-nums">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Duration
                  </div>
                  <div className="text-lg sm:text-xl font-mono font-black text-[var(--text-primary)]">
                    {workoutActive ? formatClock(elapsedSec) : "00:00"}
                  </div>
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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-default)]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-[var(--text-secondary)] mr-1">
                  Start routine:
                </span>
                {templates.map((tpl) => (
                  <Button
                    key={tpl.id}
                    variant={activeTemplateId === tpl.id && workoutActive ? "primary" : "outline"}
                    size="sm"
                    onClick={() => loadTemplateIntoLogger(tpl.id, false)}
                  >
                    <span>{tpl.name}</span>
                  </Button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {!workoutActive ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      startWorkout({
                        workoutName: workoutName.trim() || "Workout Session",
                        blocks,
                      })
                    }
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Start Workout</span>
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (
                        blocks.length === 0 ||
                        window.confirm(
                          "Discard this active workout session and stop the timer?"
                        )
                      ) {
                        endWorkout();
                      }
                    }}
                  >
                    <Trash2
                      className="h-3.5 w-3.5 text-[var(--status-danger)]"
                      aria-hidden="true"
                    />
                    <span className="text-[var(--status-danger)]">
                      Discard Workout
                    </span>
                  </Button>
                )}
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
                    ? "Add your first strength or cardio exercise below, or pick a template above."
                    : "Start an empty workout, launch a routine template above, or add an exercise to begin tracking time."}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {!workoutActive && (
                  <Button
                    variant="secondary"
                    size="sm"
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
                const lastSession = lastSessionSetByExercise.get(ex.id);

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
                          {lastSession ? (
                            isCardio ? (
                              <>
                                Last session
                                <span className="hidden sm:inline">
                                  {" "}({lastSession.session_name})
                                </span>
                                :{" "}
                                {lastSession.duration_min ?? 0} min,{" "}
                                {formatDisplayNumber(
                                  formatDistanceValue(
                                    lastSession.distance_km ?? 0,
                                    distUnit
                                  )
                                )}{" "}
                                {distUnit}
                              </>
                            ) : (
                              <>
                                Last session
                                <span className="hidden sm:inline">
                                  {" "}({lastSession.session_name})
                                </span>
                                :{" "}
                                {formatDisplayNumber(
                                  formatWeightValue(
                                    lastSession.weight_kg ?? 0,
                                    weightUnit
                                  )
                                )}{" "}
                                {weightUnit} x {lastSession.reps ?? 0} reps
                              </>
                            )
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
                            className={`grid grid-cols-12 items-end gap-2 rounded-md border p-2.5 transition-colors duration-200 ${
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
                                className={`inline-flex h-11 w-full items-center justify-center rounded border font-mono text-sm font-bold tabular-nums transition-colors duration-200 ${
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
                                <div className="col-span-4 sm:col-span-3">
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

                                <div className="col-span-3 sm:col-span-3">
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
                                <div className="col-span-4 sm:col-span-4">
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

                                <div className="col-span-3 sm:col-span-4">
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

                            <div className="col-span-3 sm:col-span-3 flex items-center justify-end gap-1.5">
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
                                <span className="hidden sm:inline">
                                  {s.completed ? "Logged" : "Done"}
                                </span>
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeSetFromBlock(bIdx, sIdx)}
                                aria-label={`Delete ${ex.name} set ${s.set_number}`}
                              >
                                <Trash2
                                  className="h-4 w-4 text-[var(--status-danger)]"
                                  aria-hidden="true"
                                />
                              </Button>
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => setIsAddExerciseModalOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Exercise to Workout</span>
            </Button>

            <Button
              variant="primary"
              size="lg"
              onClick={handleSaveWorkout}
              disabled={blocks.length === 0}
            >
              <Check className="h-5 w-5" aria-hidden="true" />
              <span>
                {editingSessionId
                  ? "Update Logged Session"
                  : "Finish & Save Workout Session"}
              </span>
            </Button>
          </div>

          {/* Recent Logged Sessions List (Allows inspecting PRs and re-saving/editing without drift) */}
          {workoutSessions.length > 0 && (
            <Card className="space-y-3 mt-6">
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Recent Completed Sessions
              </h2>
              <ul className="divide-y divide-[var(--border-default)]">
                {workoutSessions.slice(0, 5).map((sess) => {
                  const prSets = sess.sets.filter((s) => s.is_pr);
                  return (
                    <li
                      key={sess.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-[var(--text-primary)]">
                            {sess.name}
                          </span>
                          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                            ({sess.sets.length} sets)
                          </span>
                          {prSets.length > 0 && (
                            <StatusTag tone="success">
                              <Award className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{prSets.length} Strength PR</span>
                            </StatusTag>
                          )}
                        </div>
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
                          variant="ghost"
                          size="sm"
                          onClick={() => deleteWorkoutSession(sess.id)}
                          aria-label={`Delete workout session ${sess.name}`}
                        >
                          <Trash2
                            className="h-4 w-4 text-[var(--status-danger)]"
                            aria-hidden="true"
                          />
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

      {/* TAB 2: WORKOUT TEMPLATES */}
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
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteTemplate(tpl.id)}
                      aria-label={`Delete template ${tpl.name}`}
                    >
                      <Trash2
                        className="h-4 w-4 text-[var(--status-danger)]"
                        aria-hidden="true"
                      />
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
            {filteredCatalog.map((ex) => (
              <Card
                key={ex.id}
                className="flex flex-col justify-between gap-3 p-4"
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
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-default)]">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      addExerciseToWorkout(ex.id);
                      setActiveTab("logger");
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add to Active Workout</span>
                  </Button>

                  {ex.is_custom && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteCustomExercise(ex.id)}
                      aria-label={`Delete custom exercise ${ex.name}`}
                    >
                      <Trash2
                        className="h-4 w-4 text-[var(--status-danger)]"
                        aria-hidden="true"
                      />
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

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

          <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-md">
            {filteredCatalog.map((ex) => (
              <li
                key={ex.id}
                className="p-2.5 flex items-center justify-between gap-2 hover:bg-[var(--bg-muted)]"
              >
                <div>
                  <div className="text-sm font-bold text-[var(--text-primary)]">
                    {ex.name}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    {ex.muscle_group} ({ex.equipment}, {ex.tracking_type})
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
            ))}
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

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCustomExerciseModalOpen(false)}
            >
              <span>Cancel</span>
            </Button>
            <Button type="submit" variant="primary">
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
                className="grid grid-cols-12 gap-2 items-end rounded-md border border-[var(--border-default)] bg-[var(--bg-muted)] p-2.5"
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
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.muscle_group})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <Label htmlFor={`tpl-sets-${idx}`}>Sets</Label>
                  <Input
                    id={`tpl-sets-${idx}`}
                    type="number"
                    value={item.target_sets}
                    onChange={(e) =>
                      setNewTplItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                target_sets: Number(e.target.value) || 3,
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
                    value={item.target_reps}
                    onChange={(e) =>
                      setNewTplItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                target_reps: Number(e.target.value) || 10,
                              }
                            : row
                        )
                      )
                    }
                  />
                </div>

                <div className="col-span-4 sm:col-span-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setNewTplItems((prev) =>
                        prev.filter((_, i) => i !== idx)
                      )
                    }
                    disabled={newTplItems.length <= 1}
                    aria-label="Remove exercise from routine"
                  >
                    <Trash2
                      className="h-4 w-4 text-[var(--status-danger)]"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setNewTplItems((prev) => [
                  ...prev,
                  {
                    exercise_id: exercises[0]?.id ?? "",
                    target_sets: 3,
                    target_reps: 10,
                    rest_sec: 90,
                  },
                ])
              }
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Exercise Row</span>
            </Button>

            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTemplateModalOpen(false)}
              >
                <span>Cancel</span>
              </Button>
              <Button type="submit" variant="primary">
                <span>Save Routine</span>
              </Button>
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
