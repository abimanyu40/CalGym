import { z } from "zod";
import { isValidTimeZone } from "@/lib/dates";

const WeightUnitSchema = z.enum(["kg", "lbs"]);
const ThemePreferenceSchema = z.enum(["light", "dark", "system"]);
const MealTypeSchema = z.enum(["breakfast", "lunch", "dinner", "snack"]);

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
export type OnboardingFormValues = z.input<typeof OnboardingSchema>;

export const SettingsSchema = OnboardingSchema.extend({
  theme: ThemePreferenceSchema,
});

export type SettingsInput = z.infer<typeof SettingsSchema>;
export type SettingsFormValues = z.input<typeof SettingsSchema>;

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
export type FoodLogFormValues = z.input<typeof FoodLogInputSchema>;

export const SavedFoodInputSchema = z.object({
  name: z.string().trim().min(1, "Food name is required").max(120),
  serving_label: z.string().trim().min(1, "Serving size is required").max(60),
  calories_kcal: z.coerce.number().int().min(0).max(10000),
  protein_g: z.coerce.number().min(0).max(1000),
  carbs_g: z.coerce.number().min(0).max(1500),
  fat_g: z.coerce.number().min(0).max(1000),
});

export type SavedFoodInput = z.infer<typeof SavedFoodInputSchema>;
export type SavedFoodFormValues = z.input<typeof SavedFoodInputSchema>;

const DetectedFoodItemSchema = z.object({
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
    .min(1, "At least one food item is required")
    .max(25, "Maximum 25 food items per scan"),
  notes: z.string().nullable().optional(),
});

export type AIMealAnalysisResponse = z.infer<typeof AIMealAnalysisResponseSchema>;

export const AIReviewFormSchema = z.object({
  meal_type: MealTypeSchema,
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z
    .array(DetectedFoodItemSchema)
    .min(1, "Keep at least one item to log")
    .max(25, "Maximum 25 food items per scan"),
});

export type AIReviewFormInput = z.infer<typeof AIReviewFormSchema>;
export type AIReviewFormValues = z.input<typeof AIReviewFormSchema>;

export const AIFoodTextEstimateSchema = z.object({
  calories_kcal: z.coerce.number().finite().min(0).max(10000),
  protein_g: z.coerce.number().finite().min(0).max(1000),
  carbs_g: z.coerce.number().finite().min(0).max(1500),
  fat_g: z.coerce.number().finite().min(0).max(1000),
});

const BASE64_CHARS_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const WHITESPACE_RE = /\s/;

function decodeBase64Bytes(base64Str: string): Uint8Array | null {
  try {
    const clean = WHITESPACE_RE.test(base64Str)
      ? base64Str.replace(/\s+/g, "")
      : base64Str;
    if (!clean || clean.length % 4 !== 0) {
      return null;
    }
    const sample = clean.slice(0, 32);
    if (!BASE64_CHARS_RE.test(sample) && !/^[A-Za-z0-9+/]+$/.test(sample)) {
      return null;
    }
    if (clean.length > 32 && !BASE64_CHARS_RE.test(clean)) {
      return null;
    }
    if (typeof Buffer !== "undefined") {
      return new Uint8Array(Buffer.from(sample, "base64"));
    }
    const bin = atob(sample);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

function hasValidImageMagicBytes(dataUrl: string): boolean {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return false;
  const header = dataUrl.slice(0, commaIdx);
  const base64Body = dataUrl.slice(commaIdx + 1);
  const bytes = decodeBase64Bytes(base64Body);
  if (!bytes || bytes.length < 4) return false;

  if (header === "data:image/jpeg;base64") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (header === "data:image/png;base64") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (header === "data:image/webp;base64") {
    return (
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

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
    )
    .refine(hasValidImageMagicBytes, {
      message: "Image payload is corrupted or not a valid JPEG, PNG, or WebP file.",
    }),
  timezone: z.string().optional(),
});
