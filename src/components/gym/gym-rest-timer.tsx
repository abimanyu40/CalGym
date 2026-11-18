"use client";

import React, { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { formatClock, useActiveWorkoutClock } from "@/lib/active-workout";

const REST_PRESETS = [60, 90, 120, 180] as const;

function RestTimerClockDisplay({ restRunning }: { restRunning: boolean }) {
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

interface GymRestTimerCardProps {
  effectiveRestSec: number;
  restRunning: boolean;
  restHasRemaining: boolean;
  onCommitRestSec: (seconds: number) => void;
  onStartRest: (seconds: number) => void;
  onToggleRest: () => void;
  onAdjustRest: (delta: number) => void;
  onResetRest: () => void;
}

/**
 * Rest timer control card with preset chips, stepper buttons, custom numeric duration, and countdown controls.
 */
export function GymRestTimerCard({
  effectiveRestSec,
  restRunning,
  restHasRemaining,
  onCommitRestSec,
  onStartRest,
  onToggleRest,
  onAdjustRest,
  onResetRest,
}: GymRestTimerCardProps) {
  const [customRestDraft, setCustomRestDraft] = useState<string | null>(null);
  const [isCustomRestFocused, setIsCustomRestFocused] = useState(false);

  const displayedRestSec = (() => {
    if (customRestDraft !== null && customRestDraft.trim() !== "") {
      const parsed = Number(customRestDraft);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(600, Math.max(15, Math.round(parsed)));
      }
    }
    return effectiveRestSec;
  })();

  const stepCustomRestSeconds = (delta: number) => {
    const next = Math.min(600, Math.max(15, displayedRestSec + delta));
    setCustomRestDraft(null);
    onCommitRestSec(next);
  };

  const presetMatchIndex = REST_PRESETS.indexOf(
    displayedRestSec as (typeof REST_PRESETS)[number]
  );
  const isPresetSelected = !isCustomRestFocused && presetMatchIndex !== -1;
  const isCustomSlotActive = isCustomRestFocused || presetMatchIndex === -1;

  return (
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
              const isSelected = isPresetSelected && presetMatchIndex === idx;
              return (
                <button
                  key={presetSec}
                  type="button"
                  onClick={() => {
                    setIsCustomRestFocused(false);
                    setCustomRestDraft(null);
                    onCommitRestSec(presetSec);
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
                value={customRestDraft ?? String(effectiveRestSec)}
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
                    setCustomRestDraft(null);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onCommitRestSec(parsed);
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

        {restHasRemaining ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={onToggleRest}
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
              onClick={() => onAdjustRest(-15)}
            >
              <span>-15s</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => onAdjustRest(15)}
            >
              <span>+15s</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={onResetRest}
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
            onClick={() => onStartRest(displayedRestSec)}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Start {displayedRestSec}s Rest</span>
          </Button>
        )}
      </div>
    </Card>
  );
}
