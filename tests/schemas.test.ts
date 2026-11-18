import { describe, it, expect } from "vitest";
import {
  OnboardingSchema,
  FoodLogInputSchema,
  AIMealAnalysisResponseSchema,
  AIReviewFormSchema,
  AIFoodTextEstimateSchema,
  AnalyzeMealRequestSchema,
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

  it("caps AI meal analysis and review item arrays at 25 items and validates text nutrition estimates", () => {
    const sampleItem = {
      name: "Egg",
      serving_size: "1 large",
      calories_kcal: 72,
      protein_g: 6.3,
      carbs_g: 0.4,
      fat_g: 4.8,
    };
    const oversizedItems = Array.from({ length: 26 }, () => sampleItem);

    expect(
      AIMealAnalysisResponseSchema.safeParse({
        is_food: true,
        meal_name: "Huge Meal",
        items: oversizedItems,
      }).success
    ).toBe(false);

    expect(
      AIReviewFormSchema.safeParse({
        meal_type: "lunch",
        log_date: "2026-11-18",
        items: oversizedItems,
      }).success
    ).toBe(false);

    expect(
      AIFoodTextEstimateSchema.safeParse({
        calories_kcal: 350,
        protein_g: 30,
        carbs_g: 25,
        fat_g: 12,
      }).success
    ).toBe(true);

    expect(
      AIFoodTextEstimateSchema.safeParse({
        calories_kcal: -10,
        protein_g: 30,
        carbs_g: 25,
        fat_g: 12,
      }).success
    ).toBe(false);
  });

  it("verifies image magic bytes in AnalyzeMealRequestSchema and rejects forged prefixes", () => {
    // Valid JPEG SOI header: FF D8 FF E0
    const jpegBytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]).toString("base64");
    expect(
      AnalyzeMealRequestSchema.safeParse({
        imageBase64: `data:image/jpeg;base64,${jpegBytes}`,
      }).success
    ).toBe(true);

    // Valid PNG header: 89 50 4E 47 0D 0A 1A 0A
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]).toString("base64");
    expect(
      AnalyzeMealRequestSchema.safeParse({
        imageBase64: `data:image/png;base64,${pngBytes}`,
      }).success
    ).toBe(true);

    // Spoofed prefix containing ASCII text / mismatched PNG bytes under JPEG prefix
    expect(
      AnalyzeMealRequestSchema.safeParse({
        imageBase64: `data:image/jpeg;base64,${pngBytes}`,
      }).success
    ).toBe(false);
    expect(
      AnalyzeMealRequestSchema.safeParse({
        imageBase64: "data:image/jpeg;base64,QUFBQUFBQUFBQUFBQUFBQUFBQUFBQQ==",
      }).success
    ).toBe(false);
  });
});
