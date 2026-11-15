export type WeightUnit = "kg" | "lbs";
export type DistanceUnit = "km" | "mi";

const KG_TO_LBS_FACTOR = 2.20462262185;
const KM_TO_MI_FACTOR = 0.621371192237;

export function kgToLbs(kg: number): number {
  return kg * KG_TO_LBS_FACTOR;
}

export function lbsToKg(lbs: number): number {
  return lbs / KG_TO_LBS_FACTOR;
}

export function kmToMi(km: number): number {
  return km * KM_TO_MI_FACTOR;
}

export function miToKm(mi: number): number {
  return mi / KM_TO_MI_FACTOR;
}

export function getPairedDistanceUnit(weightUnit: WeightUnit): DistanceUnit {
  return weightUnit === "lbs" ? "mi" : "km";
}

export function roundToOneDecimal(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function formatDisplayNumber(value: number): string {
  const rounded = roundToOneDecimal(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatWeightValue(weightKg: number, unit: WeightUnit): number {
  const raw = unit === "lbs" ? kgToLbs(weightKg) : weightKg;
  return roundToOneDecimal(raw);
}

export function formatWeightWithUnit(
  weightKg: number,
  unit: WeightUnit
): string {
  const val = formatWeightValue(weightKg, unit);
  return `${formatDisplayNumber(val)} ${unit}`;
}

export function formatDistanceValue(
  distanceKm: number,
  unit: DistanceUnit
): number {
  const raw = unit === "mi" ? kmToMi(distanceKm) : distanceKm;
  return roundToOneDecimal(raw);
}

export function formatDistanceWithUnit(
  distanceKm: number,
  unit: DistanceUnit
): string {
  const val = formatDistanceValue(distanceKm, unit);
  return `${formatDisplayNumber(val)} ${unit}`;
}

// Keep original full-precision weight_kg if the user did not edit the displayed value.
export function resolveCanonicalWeightKg(params: {
  originalWeightKg: number | null | undefined;
  originalDisplayInput?: string;
  currentInput: string | number;
  unit: WeightUnit;
}): number {
  const currentStr = String(params.currentInput).trim();
  const parsed = Number(currentStr);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }

  if (
    params.originalWeightKg !== null &&
    params.originalWeightKg !== undefined &&
    params.originalDisplayInput !== undefined &&
    currentStr === params.originalDisplayInput.trim()
  ) {
    return params.originalWeightKg;
  }

  return params.unit === "lbs" ? lbsToKg(parsed) : parsed;
}

export function resolveCanonicalDistanceKm(params: {
  originalDistanceKm: number | null | undefined;
  originalDisplayInput?: string;
  currentInput: string | number;
  unit: DistanceUnit;
}): number {
  const currentStr = String(params.currentInput).trim();
  const parsed = Number(currentStr);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }

  if (
    params.originalDistanceKm !== null &&
    params.originalDistanceKm !== undefined &&
    params.originalDisplayInput !== undefined &&
    currentStr === params.originalDisplayInput.trim()
  ) {
    return params.originalDistanceKm;
  }

  return params.unit === "mi" ? miToKm(parsed) : parsed;
}
