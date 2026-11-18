"use client";

import React from "react";
import { Dumbbell, Play, Plus, Trash2 } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import type { ExerciseItem } from "@/data/seed-exercises";
import type { WorkoutTemplateItem } from "@/lib/store";

interface GymTemplatesTabProps {
  templates: WorkoutTemplateItem[];
  exerciseMap: ReadonlyMap<string, ExerciseItem>;
  onOpenCreateTemplate: () => void;
  onRequestDeleteTemplate: (templateId: string) => void;
  onStartTemplate: (templateId: string) => void;
}

export function GymTemplatesTab({
  templates,
  exerciseMap,
  onOpenCreateTemplate,
  onRequestDeleteTemplate,
  onStartTemplate,
}: GymTemplatesTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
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
          onClick={onOpenCreateTemplate}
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
                    onClick={() => onRequestDeleteTemplate(tpl.id)}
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
                onClick={() => onStartTemplate(tpl.id)}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>Start Routine in Logger</span>
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
