import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({ data: { user: null } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null }),
        }),
      }),
    }),
  })),
}));

import { GET as getQuota } from "@/app/api/ai/quota/route";
import { POST as analyzeMeal } from "@/app/api/ai/analyze-meal/route";
import { POST as estimateFood } from "@/app/api/ai/estimate-food/route";
import { resetEstimateFoodRateLimiter } from "@/lib/ai/rate-limit";
import { AIMealAnalysisResponseSchema } from "@/lib/schemas";
import {
  isValidUuid,
  makeId,
  resolveRestoredDeletedTemplateIds,
  shouldKeepLocalOnError,
} from "@/lib/store";

describe("AI route auth & demo cookie isolation", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalPub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnon;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPub;
    resetEstimateFoodRateLimiter();
  });

  it("rejects spoofed calgym_demo_session cookie with 401 when Supabase is configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key";

    const quotaReq = new NextRequest("http://localhost:3000/api/ai/quota", {
      headers: { cookie: "calgym_demo_session=authenticated" },
    });
    const quotaRes = await getQuota(quotaReq);
    expect(quotaRes.status).toBe(401);

    const analyzeReq = new NextRequest(
      "http://localhost:3000/api/ai/analyze-meal",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "calgym_demo_session=authenticated",
        },
        body: JSON.stringify({
          imageBase64: "data:image/jpeg;base64,AAAA",
        }),
      }
    );
    const analyzeRes = await analyzeMeal(analyzeReq);
    expect(analyzeRes.status).toBe(401);
  });

  it("allows calgym_demo_session cookie when Supabase is not configured", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";

    const quotaReq = new NextRequest("http://localhost:3000/api/ai/quota", {
      headers: { cookie: "calgym_demo_session=authenticated" },
    });
    const quotaRes = await getQuota(quotaReq);
    expect(quotaRes.status).toBe(200);
  });

  it("parses Haiku-5.5 vision responses when notes is null and calories_kcal is decimal", () => {
    const rawPayload = {
      is_food: true,
      items: [
        {
          name: "Grilled Chicken Breast",
          serving_size: "180g",
          calories_kcal: 297.6,
          protein_g: 55.8,
          carbs_g: 0,
          fat_g: 6.4,
          confidence: "high",
        },
      ],
      notes: null,
    };

    const parsed = AIMealAnalysisResponseSchema.safeParse(rawPayload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.items[0].calories_kcal).toBe(298);
      expect(parsed.data.notes).toBeNull();
    }
  });

  it("generates valid RFC-4122 UUIDs via makeId and rejects non-UUID draft strings", () => {
    const generated = makeId();
    expect(isValidUuid(generated)).toBe(true);
    expect(isValidUuid("draft-1731660000-abc")).toBe(false);
    expect(isValidUuid("tpl-push")).toBe(false);
    expect(isValidUuid("demo-user")).toBe(false);
  });

  it("enforces auth, payload bounds, and per-user rate limits on /api/ai/estimate-food", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key";

    const unauthReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "Oatmeal" }),
    });
    const unauthRes = await estimateFood(unauthReq);
    expect(unauthRes.status).toBe(401);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";

    const shortReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "a" }),
    });
    expect((await estimateFood(shortReq)).status).toBe(422);

    const oversizedReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "x".repeat(5000) }),
    });
    expect((await estimateFood(oversizedReq)).status).toBe(413);

    resetEstimateFoodRateLimiter();
    for (let i = 0; i < 20; i++) {
      const okReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "calgym_demo_session=authenticated",
        },
        body: JSON.stringify({ foodName: "Egg whites" }),
      });
      expect((await estimateFood(okReq)).status).toBe(200);
    }

    const limitedReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "Egg whites" }),
    });
    expect((await estimateFood(limitedReq)).status).toBe(429);
  });

  it("rejects oversized /api/ai/analyze-meal requests with 413 before parsing JSON", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";

    const hugeReq = new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "content-length": String(4 * 1024 * 1024),
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ imageBase64: "data:image/jpeg;base64,AAAA" }),
    });
    const res = await analyzeMeal(hugeReq);
    expect(res.status).toBe(413);
  });

  it("classifies offline/RLS errors cleanly via shouldKeepLocalOnError and preserves deleted starter templates", () => {
    expect(shouldKeepLocalOnError(null)).toBe(true);
    expect(shouldKeepLocalOnError({ code: "42501", message: "permission denied" })).toBe(true);
    expect(shouldKeepLocalOnError({ code: "PGRST205", message: "schema cache miss" })).toBe(true);
    expect(shouldKeepLocalOnError({ message: "Failed to fetch" })).toBe(true);
    expect(shouldKeepLocalOnError({ code: "23503", message: "foreign key violation" })).toBe(false);

    vi.stubGlobal("navigator", { onLine: false });
    try {
      expect(shouldKeepLocalOnError({ code: "23503", message: "foreign key violation" })).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }

    // Even when deletedTemplateIds is empty in a cached snapshot, missing starter IDs or persistedIds keep them deleted
    expect(
      resolveRestoredDeletedTemplateIds(
        {
          deletedTemplateIds: [],
          templates: [
            { id: "20000000-0000-4000-8000-000000000002" },
            { id: "custom-template-1" },
          ],
        },
        ["20000000-0000-4000-8000-000000000003"]
      ).sort()
    ).toEqual([
      "20000000-0000-4000-8000-000000000001",
      "20000000-0000-4000-8000-000000000003",
    ]);
  });
});
