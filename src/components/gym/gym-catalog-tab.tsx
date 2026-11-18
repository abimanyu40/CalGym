"use client";

import React, { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Button,
  Card,
  Input,
  Label,
  Select,
  StatusTag,
} from "@/components/ui/primitives";
import { MUSCLE_GROUPS } from "@/components/gym/gym-modals";
import type { ExerciseItem, MuscleGroup } from "@/data/seed-exercises";
import type { ExerciseLastSessionSummary } from "@/lib/fitness";

interface GymCatalogTabProps {
  filteredCatalog: ExerciseItem[];
  catalogSearch: string;
  onChangeSearch: (value: string) => void;
  catalogMuscleFilter: MuscleGroup | "All";
  onChangeMuscleFilter: (value: MuscleGroup | "All") => void;
  lastExerciseHistoryMap: ReadonlyMap<string, ExerciseLastSessionSummary>;
  formatLatestSpec: (
    ex: ExerciseItem,
    summary?: ExerciseLastSessionSummary
  ) => string | null;
  onOpenCustomExercise: () => void;
  onAddExercise: (exerciseId: string) => void;
  onDeleteCustomExercise: (exerciseId: string) => Promise<void>;
}

export function GymCatalogTab({
  filteredCatalog,
  catalogSearch,
  onChangeSearch,
  catalogMuscleFilter,
  onChangeMuscleFilter,
  lastExerciseHistoryMap,
  formatLatestSpec,
  onOpenCustomExercise,
  onAddExercise,
  onDeleteCustomExercise,
}: GymCatalogTabProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Exercise Library ({filteredCatalog.length} shown)
            </h2>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Pre-seeded strength &amp; cardio movements plus your custom exercises.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenCustomExercise}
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
                onChange={(e) => onChangeSearch(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="catalog-muscle">Filter by Muscle Group</Label>
            <Select
              id="catalog-muscle"
              value={catalogMuscleFilter}
              onChange={(e) =>
                onChangeMuscleFilter(e.target.value as MuscleGroup | "All")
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
          const lastSpec = formatLatestSpec(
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
                  <span className="uppercase font-mono">{ex.tracking_type}</span>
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
                  onClick={() => onAddExercise(ex.id)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add to Active Workout</span>
                </Button>

                {ex.is_custom && (
                  <Button
                    variant="danger-ghost"
                    size="icon"
                    disabled={deletingId === ex.id}
                    onClick={async () => {
                      if (deletingId === ex.id) return;
                      setDeletingId(ex.id);
                      try {
                        await onDeleteCustomExercise(ex.id);
                      } finally {
                        setDeletingId((prev) => (prev === ex.id ? null : prev));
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
  );
}
