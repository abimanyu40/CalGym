import { describe, it, expect } from "vitest";
import {
  OnboardingSchema,
  FoodLogInputSchema,
  AIMealAnalysisResponseSchema,
  WorkoutSetInputSchema,
  BodyMetricInputSchema,
} from "@/lib/schemas";

describe("schemas module (Zod validation for forms and AI vision output)", () => {
  it("validates onboarding preferences with fixed kcal and macro targets", () => {
    const valid = OnboardingSchema.safeParse({
      weight_unit: "kg",
      timezone: "Asia/Jakarta",
      calorie_target_kcal: 2200,
      protein_target_g: 165,
      carbs_target_g: 220,
      fat_target_g: 70,
      default_rest_sec: 90,
    });
    expect(valid.success).toBe(true);
  });

  it("validates AI meal analysis response and rejects non-food or empty items", () => {
    const validMeal = AIMealAnalysisResponseSchema.safeParse({
      is_food: true,
      meal_name: "Grilled Chicken Rice Bowl",
      items: [
        {
          name: "Grilled Chicken Breast",
          serving_size: "150g",
          calories_kcal: 248,
          protein_g: 46.5,
          carbs_g: 0,
          fat_g: 5.4,
        },
      ],
    });
    expect(validMeal.success).toBe(true);

    const invalidFood = FoodLogInputSchema.safeParse({
      log_date: "2026-11-15",
      meal_type: "lunch",
      name: "",
      servings: 0,
      calories_kcal: -50,
      protein_g: 10,
      carbs_g: 10,
      fat_g: 5,
    });
    expect(invalidFood.success).toBe(false);
  });

  it("enforces strength vs cardio constraints on WorkoutSetInputSchema", () => {
    const strengthValid = WorkoutSetInputSchema.safeParse({
      tracking_type: "strength",
      set_number: 1,
      weight_kg: 60,
      reps: 10,
      completed: true,
    });
    expect(strengthValid.success).toBe(true);

    const strengthMissingReps = WorkoutSetInputSchema.safeParse({
      tracking_type: "strength",
      set_number: 1,
      weight_kg: 60,
      reps: 0,
      completed: true,
    });
    expect(strengthMissingReps.success).toBe(false);

    const cardioValid = WorkoutSetInputSchema.safeParse({
      tracking_type: "cardio",
      set_number: 1,
      duration_min: 25,
      distance_km: 4.2,
      completed: true,
    });
    expect(cardioValid.success).toBe(true);
  });

  it("validates BodyMetricInputSchema with weight only (no body fat percentage)", () => {
    const valid = BodyMetricInputSchema.safeParse({
      log_date: "2026-11-15",
      weight_display: 74.5,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toEqual({
        log_date: "2026-11-15",
        weight_display: 74.5,
      });
    }

    const invalid = BodyMetricInputSchema.safeParse({
      log_date: "2026-11-15",
      weight_display: 0,
    });
    expect(invalid.success).toBe(false);
  });
});
