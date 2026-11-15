import { describe, it, expect, vi } from "vitest";
import { analyzeMealPhotoWithAI, AIProviderError } from "@/lib/ai/provider";

describe("AI Vision provider module (OpenAI-compatible /v1/chat/completions)", () => {
  it("calls /chat/completions with base64 image and parses structured food JSON", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                is_food: true,
                meal_name: "Steak and Eggs",
                items: [
                  {
                    name: "Sirloin Steak",
                    serving_size: "200g",
                    calories_kcal: 412,
                    protein_g: 54,
                    carbs_g: 0,
                    fat_g: 20,
                  },
                  {
                    name: "Whole Eggs",
                    serving_size: "2 large",
                    calories_kcal: 144,
                    protein_g: 12.6,
                    carbs_g: 0.8,
                    fat_g: 9.6,
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    const result = await analyzeMealPhotoWithAI(
      {
        base64DataUrl: "data:image/jpeg;base64,aGVsbG8=",
      },
      {
        baseUrl: "https://api.example.com/v1",
        apiKey: "test-key",
        model: "Haiku-5.5",
        fetchImpl: mockFetch as unknown as typeof fetch,
      }
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.meal_name).toBe("Steak and Eggs");
    expect(result.items).toHaveLength(2);
    expect(result.items[0].calories_kcal).toBe(412);
  });

  it("throws refundable AIProviderError when model reports non-food image", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                is_food: false,
                meal_name: "Not food",
                items: [],
              }),
            },
          },
        ],
      }),
    });

    await expect(
      analyzeMealPhotoWithAI(
        { base64DataUrl: "data:image/jpeg;base64,aGVsbG8=" },
        {
          baseUrl: "https://api.example.com/v1",
          apiKey: "test-key",
          model: "Haiku-5.5",
          fetchImpl: mockFetch as unknown as typeof fetch,
        }
      )
    ).rejects.toMatchObject({
      name: "AIProviderError",
      code: "NOT_FOOD",
      shouldRefundQuota: true,
    } satisfies Partial<AIProviderError>);
  });

  it("throws CONFIG_MISSING when API key is missing or placeholder", async () => {
    await expect(
      analyzeMealPhotoWithAI(
        { base64DataUrl: "data:image/jpeg;base64,aGVsbG8=" },
        {
          baseUrl: "https://api.example.com/v1",
          apiKey: "your-ai-api-key",
        }
      )
    ).rejects.toMatchObject({
      code: "CONFIG_MISSING",
      shouldRefundQuota: true,
    });
  });
});
