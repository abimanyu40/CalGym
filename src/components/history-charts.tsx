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
  section = "all",
  calorieData,
  calorieTarget,
  weightData,
  weightUnit,
  strengthData,
  selectedExerciseName,
}: {
  section?: "calories" | "gym" | "all";
  calorieData: CalorieChartDatum[];
  calorieTarget: number;
  weightData: WeightChartDatum[];
  weightUnit: string;
  strengthData: StrengthChartDatum[];
  selectedExerciseName: string;
}) {
  const showCalories = section === "all" || section === "calories";
  const showGym = section === "all" || section === "gym";

  return (
    <div className="space-y-6">
      {showCalories && (
        <>
          {/* Chart 1: Question-driven title per antislop-ui */}
          <div className="rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-strong)" opacity={0.35} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                  <YAxis tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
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
                    stroke="var(--status-success)"
                    strokeDasharray="4 4"
                    strokeWidth={2}
                  />
                  <Bar
                    dataKey="calories_kcal"
                    name="Consumed (kcal)"
                    fill="var(--accent-primary)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                How has body weight trended over logged weigh-ins ({weightUnit})?
              </h3>
              <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
                1-decimal display converted from canonical kg storage.
              </p>
            </div>

            {weightData.length === 0 ? (
              <div className="h-56 flex items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] p-4 text-xs text-[var(--text-secondary)] text-center">
                No body weight entries logged yet. Use &ldquo;Log Body Weight&rdquo; on the Today Dashboard to start tracking your trend.
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-strong)" opacity={0.35} />
                    <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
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
                      stroke="var(--accent-primary)"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "var(--accent-primary)" }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </>
      )}

      {showGym && (
        <div className="rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              How is estimated 1RM and top set weight progressing for {selectedExerciseName} ({weightUnit})?
            </h3>
            <p className="hidden sm:block text-xs text-[var(--text-secondary)]">
              Calculated via Epley formula across completed strength sessions.
            </p>
          </div>

          {strengthData.length === 0 ? (
            <div className="h-56 flex items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] p-4 text-xs text-[var(--text-secondary)] text-center">
              No completed sets recorded for {selectedExerciseName} yet. Log a session in the Gym tab to chart your strength progression.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={strengthData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-strong)" opacity={0.35} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
                  <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "var(--text-secondary)" }} />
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
                    stroke="var(--accent-primary)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: "var(--accent-primary)" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="max_weight"
                    name={`Max Weight (${weightUnit})`}
                    stroke="var(--status-success)"
                    strokeWidth={2}
                    dot={{ r: 3, fill: "var(--status-success)" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
