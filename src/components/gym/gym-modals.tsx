"use client";

import React, { useMemo, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import {
  Button,
  Input,
  Label,
  ModalDialog,
  Select,
} from "@/components/ui/primitives";
import type {
  ExerciseItem,
  MuscleGroup,
  TrackingType,
} from "@/data/seed-exercises";

export const MUSCLE_GROUPS: MuscleGroup[] = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Legs",
  "Core",
  "Cardio",
];

const MAX_TEMPLATE_EXERCISES = 30;
let templateRowSeq = 0;

function nextTemplateRowId(): string {
  templateRowSeq += 1;
  return `tpl-row-${templateRowSeq}`;
}

interface AddExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  exercises: ExerciseItem[];
  formatLatestSpec: (ex: ExerciseItem) => string | null;
  onSelect: (exerciseId: string) => void;
}

export function AddExerciseModal({
  isOpen,
  onClose,
  exercises,
  formatLatestSpec,
  onSelect,
}: AddExerciseModalProps) {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [searchQuery, setSearchQuery] = useState("");
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setSearchQuery("");
    }
  }

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return exercises;
    return exercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q)
    );
  }, [exercises, searchQuery]);

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-2xl">
          {filteredExercises.length === 0 ? (
            <li className="p-4 text-center text-xs text-[var(--text-secondary)]">
              No matching exercises found.
            </li>
          ) : (
            filteredExercises.map((ex) => {
              const lastSpec = formatLatestSpec(ex);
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
                    onClick={() => onSelect(ex.id)}
                  >
                    <span>Select</span>
                  </Button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </ModalDialog>
  );
}

interface CustomExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    muscle_group: MuscleGroup;
    equipment: string;
    tracking_type: TrackingType;
  }) => Promise<void>;
}

export function CustomExerciseModal({
  isOpen,
  onClose,
  onCreate,
}: CustomExerciseModalProps) {
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [muscleGroup, setMuscleGroup] = useState<MuscleGroup>("Chest");
  const [equipment, setEquipment] = useState("Dumbbell");
  const [trackingType, setTrackingType] = useState<TrackingType>("strength");
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setName("");
      setNameError(null);
      setMuscleGroup("Chest");
      setEquipment("Dumbbell");
      setTrackingType("strength");
      setIsSubmitting(false);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const trimmedName = name.trim().slice(0, 120);
    if (trimmedName.length < 2) {
      setNameError("Exercise name must be at least 2 characters.");
      return;
    }

    setNameError(null);
    setIsSubmitting(true);
    try {
      await onCreate({
        name: trimmedName,
        muscle_group: muscleGroup,
        equipment: equipment.trim().slice(0, 60) || "Bodyweight",
        tracking_type: trackingType,
      });
    } catch (err) {
      setNameError(
        err instanceof Error ? err.message : "Failed to save custom exercise."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Create Custom Exercise"
      description="Custom exercises are private to your account under RLS (is_custom = true)."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="custom-ex-name">Exercise Name</Label>
          <Input
            id="custom-ex-name"
            placeholder="e.g., Pendlay Barbell Row"
            minLength={2}
            maxLength={120}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            required
          />
          {nameError && (
            <p className="mt-1 text-xs font-medium text-[var(--status-danger)]">
              {nameError}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label htmlFor="custom-ex-muscle">Muscle Group</Label>
            <Select
              id="custom-ex-muscle"
              value={muscleGroup}
              onChange={(e) => setMuscleGroup(e.target.value as MuscleGroup)}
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
              maxLength={60}
              value={equipment}
              onChange={(e) => setEquipment(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="custom-ex-type">Tracking Type</Label>
            <Select
              id="custom-ex-type"
              value={trackingType}
              onChange={(e) => setTrackingType(e.target.value as TrackingType)}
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
            disabled={isSubmitting}
            onClick={onClose}
          >
            <span>Cancel</span>
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            disabled={isSubmitting}
          >
            <span>{isSubmitting ? "Saving..." : "Save Custom Exercise"}</span>
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}

interface CreateTemplateModalProps {
  isOpen: boolean;
  onClose: () => void;
  exercises: ExerciseItem[];
  onCreate: (input: {
    name: string;
    exercises: Array<{
      exercise_id: string;
      target_sets: number;
      target_reps: number;
      rest_sec: number;
    }>;
  }) => Promise<void>;
}

export function CreateTemplateModal({
  isOpen,
  onClose,
  exercises,
  onCreate,
}: CreateTemplateModalProps) {
  const defaultExerciseId =
    exercises[0]?.id ?? "10000000-0000-4000-8000-000000000001";

  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [name, setName] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [items, setItems] = useState<
    Array<{
      rowId: string;
      exercise_id: string;
      target_sets: string;
      target_reps: string;
      rest_sec: number;
    }>
  >(() => [
    {
      rowId: nextTemplateRowId(),
      exercise_id: defaultExerciseId,
      target_sets: "3",
      target_reps: "8",
      rest_sec: 90,
    },
  ]);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setName("");
      setSubmitError(null);
      setIsSubmitting(false);
      setItems([
        {
          rowId: nextTemplateRowId(),
          exercise_id: defaultExerciseId,
          target_sets: "3",
          target_reps: "8",
          rest_sec: 90,
        },
      ]);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const trimmedName = name.trim().slice(0, 120);
    if (!trimmedName || items.length === 0) {
      setSubmitError("Enter a routine name and at least one exercise.");
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);
    try {
      await onCreate({
        name: trimmedName,
        exercises: items.slice(0, MAX_TEMPLATE_EXERCISES).map((item) => ({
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
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Failed to save workout template."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Create Workout Routine Template"
      description="Save a reusable routine for Push, Pull, Legs, or Upper/Lower days."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <p
            role="alert"
            className="text-xs font-semibold text-[var(--status-danger)]"
          >
            {submitError}
          </p>
        )}
        <div>
          <Label htmlFor="new-tpl-name">Routine Name</Label>
          <Input
            id="new-tpl-name"
            placeholder="e.g., Upper Body Hypertrophy"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="space-y-2.5">
          {items.map((item, idx) => (
            <div
              key={item.rowId}
              className="grid grid-cols-12 gap-2 items-end rounded-2xl border border-[var(--border-default)] bg-[var(--bg-muted)] p-3"
            >
              <div className="col-span-12 sm:col-span-6">
                <Label htmlFor={`tpl-ex-${idx}`}>Exercise</Label>
                <Select
                  id={`tpl-ex-${idx}`}
                  value={item.exercise_id}
                  onChange={(e) =>
                    setItems((prev) =>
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
                    setItems((prev) =>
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
                    setItems((prev) =>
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
                    setItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  disabled={items.length <= 1}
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
            disabled={items.length >= MAX_TEMPLATE_EXERCISES}
            onClick={() =>
              setItems((prev) =>
                prev.length >= MAX_TEMPLATE_EXERCISES
                  ? prev
                  : [
                      ...prev,
                      {
                        rowId: nextTemplateRowId(),
                        exercise_id: exercises[0]?.id ?? "",
                        target_sets: "3",
                        target_reps: "10",
                        rest_sec: 90,
                      },
                    ]
              )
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
              disabled={isSubmitting}
              onClick={onClose}
            >
              <span>Cancel</span>
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={isSubmitting}
            >
              <span>{isSubmitting ? "Saving..." : "Save Routine"}</span>
            </Button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
