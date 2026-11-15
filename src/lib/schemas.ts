import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

export const WeightUnitSchema = z.enum(["kg", "lbs"]);
export const ThemePreferenceSchema = z.enum(["light", "dark", "system"]);
export const MealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);
export const TrackingTypeSchema = z.enum(["strength", "cardio"]);
export const MuscleGroupSchema = z.enum([
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Legs",
  "Core",
  "Cardio",
]);

export const OnboardingSchema = z.object({
  weight_unit: WeightUnitSchema,
  timezone: z.string().min(1).refine(isValidTimeZone, {
    message: "Please select a valid IANA timezone.",
  }),
  calorie_target_kcal: z.coerce
    .number()
    .int()
    .min(500, "Minimum target is 500 kcal")
    .max(15000, "Maximum target is 15,000 kcal"),
  protein_target_g: z.coerce.number().int().min(10).max(1000),
  carbs_target_g: z.coerce.number().int().min(0).max(2000),
  fat_target_g: z.coerce.number().int().min(10).max(500),
  default_rest_sec: z.coerce.number().int().min(15).max(600),
});

export type OnboardingInput = z.infer<typeof OnboardingSchema>;

export const SettingsSchema = OnboardingSchema.extend({
  theme: ThemePreferenceSchema,
});

export type SettingsInput = z.infer<typeof SettingsSchema>;

export const FoodLogInputSchema = z.object({
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  meal_type: MealTypeSchema,
  name: z.string().trim().min(1, "Food name is required").max(120),
  servings: z.coerce.number().positive("Servings must be greater than 0").max(100),
  calories_kcal: z.coerce.number().int().min(0, "Calories cannot be negative").max(10000),
  protein_g: z.coerce.number().min(0).max(1000),
  carbs_g: z.coerce.number().min(0).max(1500),
  fat_g: z.coerce.number().min(0).max(1000),
  source: z.enum(["manual", "ai_photo", "saved"]).optional(),
});

export type FoodLogInput = z.infer<typeof FoodLogInputSchema>;

export const SavedFoodInputSchema = z.object({
  name: z.string().trim().min(1, "Food name is required").max(120),
  serving_label: z.string().trim().min(1, "Serving size is required").max(60),
  calories_kcal: z.coerce.number().int().min(0).max(10000),
  protein_g: z.coerce.number().min(0).max(1000),
  carbs_g: z.coerce.number().min(0).max(1500),
  fat_g: z.coerce.number().min(0).max(1000),
});

export type SavedFoodInput = z.infer<typeof SavedFoodInputSchema>;

export const DetectedFoodItemSchema = z.object({
  name: z.string().trim().min(1, "Item name is required").max(120),
  serving_size: z.string().trim().min(1, "Serving size is required").max(60),
  calories_kcal: z.coerce
    .number()
    .min(0)
    .max(10000)
    .transform((n) => Math.round(n)),
  protein_g: z.coerce.number().min(0).max(1000),
  carbs_g: z.coerce.number().min(0).max(1500),
  fat_g: z.coerce.number().min(0).max(1000),
});

export type DetectedFoodItem = z.infer<typeof DetectedFoodItemSchema>;

export const AIMealAnalysisResponseSchema = z.object({
  is_food: z.boolean().optional().default(true),
  meal_name: z
    .string()
    .trim()
    .optional()
    .default("Analyzed Meal")
    .transform((v) => (v && v.length > 0 ? v.slice(0, 120) : "Analyzed Meal")),
  items: z
    .array(DetectedFoodItemSchema)
    .min(1, "At least one food item is required"),
  notes: z.string().nullable().optional(),
});

export type AIMealAnalysisResponse = z.infer<typeof AIMealAnalysisResponseSchema>;

export const AIReviewFormSchema = z.object({
  meal_type: MealTypeSchema,
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(DetectedFoodItemSchema).min(1, "Keep at least one item to log"),
});

export type AIReviewFormInput = z.infer<typeof AIReviewFormSchema>;

export const AnalyzeMealRequestSchema = z.object({
  imageBase64: z
    .string()
    .min(20, "Image payload is required")
    .refine(
      (val) =>
        val.startsWith("data:image/jpeg;base64,") ||
        val.startsWith("data:image/png;base64,") ||
        val.startsWith("data:image/webp;base64,"),
      {
        message: "Only JPEG, PNG, or WebP images are supported.",
      }
    ),
  timezone: z.string().optional(),
});

export const CustomExerciseInputSchema = z.object({
  name: z.string().trim().min(2, "Exercise name is required").max(100),
  muscle_group: MuscleGroupSchema,
  equipment: z.string().trim().min(2, "Equipment is required").max(60),
  tracking_type: TrackingTypeSchema,
});

export type CustomExerciseInput = z.infer<typeof CustomExerciseInputSchema>;

export const WorkoutSetInputSchema = z
  .object({
    tracking_type: TrackingTypeSchema,
    set_number: z.number().int().min(1),
    weight_kg: z.number().min(0).nullable().optional(),
    reps: z.number().int().nullable().optional(),
    duration_min: z.number().min(0).nullable().optional(),
    distance_km: z.number().min(0).nullable().optional(),
    completed: z.boolean(),
  })
  .superRefine((val, ctx) => {
    if (val.tracking_type === "strength") {
      if (
        val.weight_kg === null ||
        val.weight_kg === undefined ||
        val.weight_kg < 0 ||
        !val.reps ||
        val.reps <= 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Strength sets require weight >= 0 and reps > 0.",
        });
      }
    } else {
      const hasDuration = typeof val.duration_min === "number" && val.duration_min > 0;
      const hasDistance = typeof val.distance_km === "number" && val.distance_km > 0;
      if (!hasDuration && !hasDistance) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Cardio sets require duration > 0 or distance > 0.",
        });
      }
    }
  });

export const BodyMetricInputSchema = z.object({
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight_display: z.coerce.number().positive("Weight must be greater than 0").max(700),
  body_fat_pct: z
    .union([z.literal(""), z.coerce.number().min(2).max(75)])
    .optional(),
});

export type BodyMetricInput = z.infer<typeof BodyMetricInputSchema>;
