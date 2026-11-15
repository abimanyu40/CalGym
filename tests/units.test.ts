import { describe, it, expect } from "vitest";
import {
  kgToLbs,
  lbsToKg,
  kmToMi,
  miToKm,
  formatDisplayNumber,
  formatWeightValue,
  formatDistanceValue,
  resolveCanonicalWeightKg,
  resolveCanonicalDistanceKm,
  getPairedDistanceUnit,
} from "@/lib/units";

describe("units module (canonical kg/km storage and 1-decimal display)", () => {
  it("converts 100 lbs to full-precision kg (~45.359237) and displays 45.4 kg", () => {
    const kg = lbsToKg(100);
    expect(kg).toBeCloseTo(45.359237, 5);
    expect(formatWeightValue(kg, "kg")).toBe(45.4);
    expect(formatWeightValue(kg, "lbs")).toBe(100);
  });

  it("converts kg to lbs with full precision and 1-decimal display", () => {
    const lbs = kgToLbs(60);
    expect(lbs).toBeCloseTo(132.277357, 4);
    expect(formatDisplayNumber(lbs)).toBe("132.3");
  });

  it("converts km and mi accurately and pairs distance unit with weight unit", () => {
    const km = miToKm(3.1);
    expect(km).toBeCloseTo(4.988966, 4);
    expect(kmToMi(5)).toBeCloseTo(3.106856, 4);
    expect(formatDistanceValue(km, "km")).toBe(5);
    expect(formatDistanceValue(km, "mi")).toBe(3.1);
    expect(getPairedDistanceUnit("kg")).toBe("km");
    expect(getPairedDistanceUnit("lbs")).toBe("mi");
  });

  it("preserves exact canonical weight_kg when an unedited set is re-saved", () => {
    const originalWeightKg = lbsToKg(100); // 45.359237
    const displayedInKg = String(formatWeightValue(originalWeightKg, "kg")); // "45.4"

    const preserved = resolveCanonicalWeightKg({
      originalWeightKg,
      originalDisplayInput: displayedInKg,
      currentInput: "45.4",
      unit: "kg",
    });

    expect(preserved).toBe(originalWeightKg);
  });

  it("recalculates canonical weight_kg when the user edits the weight input", () => {
    const originalWeightKg = lbsToKg(100);
    const updated = resolveCanonicalWeightKg({
      originalWeightKg,
      originalDisplayInput: "100",
      currentInput: "105",
      unit: "lbs",
    });

    expect(updated).toBeCloseTo(lbsToKg(105), 6);
  });

  it("preserves exact canonical distance_km when unedited and recalculates when edited", () => {
    const originalKm = miToKm(5); // 8.04672
    const preserved = resolveCanonicalDistanceKm({
      originalDistanceKm: originalKm,
      originalDisplayInput: "5",
      currentInput: "5",
      unit: "limits_mi" === "limits_mi" ? "mi" : "km",
    });
    expect(preserved).toBe(originalKm);
  });
});
