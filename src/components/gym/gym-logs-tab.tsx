"use client";

import React from "react";
import { Award, Dumbbell, Trash2 } from "lucide-react";
import { Button, Card, StatusTag } from "@/components/ui/primitives";
import type { ExerciseItem } from "@/data/seed-exercises";
import type { WorkoutSessionEntry } from "@/lib/store";

function formatSessionDuration(
  startIso: string,
  endIso: string | null
): string | null {
  if (!endIso) return null;
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return null;
  }
  const mins = Math.max(1, Math.round((endMs - startMs) / 60000));
  return `${mins} min`;
}

interface GymLogsTabProps {
  workoutSessions: WorkoutSessionEntry[];
  exerciseMap: ReadonlyMap<string, ExerciseItem>;
  timezone: string;
  onEditSession: (sessionId: string) => void;
  onRequestDeleteSession: (sessionId: string) => void;
}

export function GymLogsTab({
  workoutSessions,
  exerciseMap,
  timezone,
  onEditSession,
  onRequestDeleteSession,
}: GymLogsTabProps) {
  return (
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
                        timeZone: timezone,
                      })}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onEditSession(sess.id)}
                    >
                      <span>Edit Session</span>
                    </Button>
                    <Button
                      variant="danger-ghost"
                      size="icon"
                      onClick={() => onRequestDeleteSession(sess.id)}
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
  );
}
