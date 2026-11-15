"use client";

import React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";

export interface CalorieChartDatum {
  date: string;
  shortDate: string;
  calories_kcal: number;
  target_kcal: number;
}

export interface WeightChartDatum {
  date: string;
  shortDate: string;
  weight_display: number;
}

export interface StrengthChartDatum {
  date: string;
  shortDate: string;
  max_weight: number;
  est_1rm: number;
  volume: number;
}

export function HistoryCharts({
  calorieData,
  calorieTarget,
  weightData,
  weightUnit,
  strengthData,
  selectedExerciseName,
}: {
  calorieData: CalorieChartDatum[];
  calorieTarget: number;
  weightData: WeightChartDatum[];
  weightUnit: string;
  strengthData: StrengthChartDatum[];
  selectedExerciseName: string;
}) {
  return (
    <div className="space-y-6">
      {/* Chart 1: Question-driven title per antislop-ui */}
      <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            How did daily calorie intake compare against your fixed {calorieTarget} kcal target?
          </h3>
          <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
            Bars show logged daily kcal; dashed line marks your fixed daily intake target.
          </p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={calorieData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#64748B" opacity={0.25} />
              <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "#64748B" }} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                  fontSize: "12px",
                }}
              />
              <ReferenceLine
                y={calorieTarget}
                stroke="#15803D"
                strokeDasharray="4 4"
                strokeWidth={2}
              />
              <Bar
                dataKey="calories_kcal"
                name="Consumed (kcal)"
                fill="#C2410C"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 2 & 3 Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              How has body weight trended over logged weigh-ins ({weightUnit})?
            </h3>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              1-decimal display converted from canonical kg storage.
            </p>
          </div>

          {weightData.length === 0 ? (
            <div className="h-56 flex items-center justify-center rounded border border-dashed border-[var(--border-strong)] p-4 text-xs text-[var(--text-secondary)] text-center">
              No body weight entries logged yet. Use &ldquo;Log Body Weight&rdquo; on the Today Dashboard to start tracking your trend.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weightData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#64748B" opacity={0.25} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="weight_display"
                    name={`Weight (${weightUnit})`}
                    stroke="#C2410C"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#C2410C" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              How is estimated 1RM and top set weight progressing for {selectedExerciseName} ({weightUnit})?
            </h3>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Calculated via Epley formula across completed strength sessions.
            </p>
          </div>

          {strengthData.length === 0 ? (
            <div className="h-56 flex items-center justify-center rounded border border-dashed border-[var(--border-strong)] p-4 text-xs text-[var(--text-secondary)] text-center">
              No completed sets recorded for {selectedExerciseName} yet. Log a session in the Gym tab to chart your strength progression.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={strengthData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#64748B" opacity={0.25} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-surface)",
                      borderColor: "var(--border-strong)",
                      color: "var(--text-primary)",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="est_1rm"
                    name={`Est. 1RM (${weightUnit})`}
                    stroke="#C2410C"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "#C2410C" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="max_weight"
                    name={`Max Weight (${weightUnit})`}
                    stroke="#15803D"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "#15803D" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
