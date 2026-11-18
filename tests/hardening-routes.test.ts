import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockGetUser = vi.fn();
const mockExchangeCodeForSession = vi.fn();
const mockSignOut = vi.fn(async () => ({ error: null }));
const mockProfileMaybeSingle = vi.fn<
  () => Promise<{ data: { timezone?: string; onboarding_completed?: boolean } | null }>
>(async () => ({
  data: { timezone: "America/Los_Angeles" },
}));
const mockRpc = vi.fn();
const mockDeleteUser = vi.fn(async () => ({ error: null }));
const mockDeleteCalls: string[] = [];

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
      exchangeCodeForSession: mockExchangeCodeForSession,
      signOut: mockSignOut,
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: mockProfileMaybeSingle,
        }),
      }),
    }),
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({
    rpc: mockRpc,
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { scan_count: 0 }, error: null }),
          }),
        }),
      }),
      delete: () => {
        const chain = {
          eq: () => chain,
          then: (resolve: (value: { error: null }) => void) => {
            mockDeleteCalls.push(table);
            resolve({ error: null });
          },
        };
        return chain;
      },
    }),
    auth: {
      admin: {
        deleteUser: mockDeleteUser,
      },
    },
  })),
}));

import { GET as authCallback } from "@/app/auth/callback/route";
import { POST as analyzeMeal } from "@/app/api/ai/analyze-meal/route";
import { POST as estimateFood } from "@/app/api/ai/estimate-food/route";
import { DELETE as deleteAccount } from "@/app/api/account/route";
import {
  resetDemoQuotaStoreForTests,
  resolveQuotaScanDate,
} from "@/lib/ai/quota-ledger";
import { verifySameOriginRequest } from "@/lib/ai/auth";
import { resetEstimateFoodRateLimiter } from "@/lib/ai/rate-limit";
import { isAllowedAiBaseUrl } from "@/lib/ai/provider";
import { resolveSafeCallbackOrigin } from "@/lib/supabase/config";

describe("Security & Hardening Route Suites", () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    resetDemoQuotaStoreForTests();
    resetEstimateFoodRateLimiter();
    mockGetUser.mockReset();
    mockExchangeCodeForSession.mockReset();
    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: null },
      error: { message: "invalid code" },
    });
    mockSignOut.mockReset();
    mockProfileMaybeSingle.mockReset();
    mockProfileMaybeSingle.mockResolvedValue({
      data: { timezone: "America/Los_Angeles" },
    });
    mockRpc.mockReset();
    mockDeleteUser.mockReset();
    mockDeleteUser.mockResolvedValue({ error: null });
    mockDeleteCalls.length = 0;
  });

  afterEach(() => {
    process.env = { ...savedEnv };
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("blocks spoofed x-forwarded-host/proto headers on /auth/callback and falls back safely", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "";
    process.env.VERCEL = "1";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "calgym.vercel.app";
    process.env.VERCEL_URL = "calgym-preview.vercel.app";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";

    const spoofedReq = new NextRequest("https://calgym.vercel.app/auth/callback?next=/today", {
      headers: {
        "x-forwarded-host": "evil.attacker.com",
        "x-forwarded-proto": "javascript",
      },
    });
    expect(resolveSafeCallbackOrigin(spoofedReq)).toBe("https://calgym.vercel.app");

    const spoofRes = await authCallback(spoofedReq);
    expect(spoofRes.headers.get("location")).toBe(
      "https://calgym.vercel.app/login?error=auth_callback_failed"
    );

    const validPreviewReq = new NextRequest(
      "https://calgym.vercel.app/auth/callback?next=/today",
      {
        headers: {
          "x-forwarded-host": "calgym-preview.vercel.app",
          "x-forwarded-proto": "https",
        },
      }
    );
    expect(resolveSafeCallbackOrigin(validPreviewReq)).toBe(
      "https://calgym-preview.vercel.app"
    );

    process.env.NEXT_PUBLIC_SITE_URL = "https://app.calgym.dev";
    expect(resolveSafeCallbackOrigin(validPreviewReq)).toBe("https://app.calgym.dev");
  });

  it("keys AI scan quota strictly on UTC in Supabase mode and hides internal model/status on failure", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";
    process.env.AI_API_BASE_URL = "https://ai.example.com/v1";
    process.env.AI_API_KEY = "secret-ai-key";
    process.env.AI_VISION_MODEL = "Internal-Secret-Model-99";

    const utcInfo = resolveQuotaScanDate("Pacific/Kiritimati");
    expect(utcInfo.resetZoneLabel).toBe("UTC");
    expect(utcInfo.scanDate).toBe(new Date().toISOString().slice(0, 10));

    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetUser.mockResolvedValue({
      data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "increment_ai_scan_if_under_limit") {
        return { data: [{ allowed: true, new_count: 1, reason: "OK" }], error: null };
      }
      if (fn === "decrement_ai_scan") {
        return { data: 0, error: null };
      }
      return { data: null, error: null };
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      })
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const req = new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
        timezone: "Pacific/Kiritimati",
      }),
    });

    const res = await analyzeMeal(req);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.message).not.toContain("Internal-Secret-Model-99");
    expect(body.error.message).not.toContain("503");

    // Verify increment used UTC date regardless of client timezone & decrement refunded on failure
    expect(mockRpc).toHaveBeenCalledWith("increment_ai_scan_if_under_limit", {
      p_user_id: userId,
      p_scan_date: utcInfo.scanDate,
      p_user_limit: 10,
      p_global_limit: null,
    });
    expect(mockRpc).toHaveBeenCalledWith("decrement_ai_scan", {
      p_user_id: userId,
      p_scan_date: utcInfo.scanDate,
    });
  });

  it("charges daily AI quota on /api/ai/estimate-food only for unlisted LLM lookups and refunds on fallback", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";
    process.env.AI_API_BASE_URL = "https://ai.example.com/v1";
    process.env.AI_API_KEY = "secret-ai-key";

    // 1. Dictionary match ("Egg whites") costs 0 AI quota
    const dictReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "Egg whites" }),
    });
    const dictRes = await estimateFood(dictReq);
    expect(dictRes.status).toBe(200);
    const dictJson = await dictRes.json();
    expect(dictJson.estimate.source).toBe("dictionary");
    expect(dictJson.quota).toBeUndefined();

    // 2. Unlisted dish calling AI upstream reserves and consumes 1 quota
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  calories_kcal: 480,
                  protein_g: 28,
                  carbs_g: 52,
                  fat_g: 16,
                }),
              },
            },
          ],
        }),
      })
    );

    for (let i = 1; i <= 10; i++) {
      const aiReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "calgym_demo_session=authenticated",
        },
        body: JSON.stringify({ foodName: "Dragonfruit Chia Parfait" }),
      });
      const res = await estimateFood(aiReq);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.estimate.source).toBe("ai");
      expect(data.quota.used).toBe(i);
      expect(data.quota.remaining).toBe(10 - i);
    }

    // 11th unlisted dish hits 429 daily quota limit
    const blockedReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "Dragonfruit Chia Parfait" }),
    });
    const blockedRes = await estimateFood(blockedReq);
    expect(blockedRes.status).toBe(429);

    // 3. Dictionary fallback after upstream failure refunds quota cleanly
    resetDemoQuotaStoreForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      })
    );

    const failReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ foodName: "Dragonfruit Chia Parfait" }),
    });
    const failRes = await estimateFood(failReq);
    expect(failRes.status).toBe(200);
    const failJson = await failRes.json();
    expect(failJson.estimate.source).toBe("dictionary");
    expect(failJson.estimate.aiFallback).toBe(true);
    expect(failJson.quota).toBeUndefined();
    expect(failJson.refundedQuota?.remaining).toBe(10);
  });

  it("enforces auth and FK-safe cascaded data cleanup on DELETE /api/account", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";

    const demoUnauth = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", { method: "DELETE" })
    );
    expect(demoUnauth.status).toBe(401);

    const demoOk = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", {
        method: "DELETE",
        headers: { cookie: "calgym_demo_session=authenticated" },
      })
    );
    expect(demoOk.status).toBe(200);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "";
    const userId = "22222222-2222-4222-8222-222222222222";
    mockGetUser.mockResolvedValue({ data: { user: { id: userId } } });

    const missingRole = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", { method: "DELETE" })
    );
    expect(missingRole.status).toBe(503);

    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_api_rate_limit") {
        return { data: [{ allowed: true, remaining: 4 }], error: null };
      }
      return { data: null, error: null };
    });
    const deletedViaRpc = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", { method: "DELETE" })
    );
    expect(deletedViaRpc.status).toBe(200);
    expect(mockRpc).toHaveBeenCalledWith("delete_user_account_data", {
      p_user_id: userId,
    });
    expect(mockDeleteUser).toHaveBeenCalledWith(userId);

    // Fallback when migration 0002 has not been applied clears workout_sets before deleteUser
    mockDeleteCalls.length = 0;
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "delete_user_account_data") {
        return { data: null, error: { code: "PGRST202", message: "missing" } };
      }
      return { data: [{ allowed: true, remaining: 4 }], error: null };
    });
    const deletedViaFallback = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", { method: "DELETE" })
    );
    expect(deletedViaFallback.status).toBe(200);
    expect(mockDeleteCalls).toEqual(["workout_sets"]);
  });

  it("blocks cross-site origins, enforces HTTPS AI base URLs in production, and rate-limits /api/ai/analyze-meal", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";

    const crossSiteDelete = await deleteAccount(
      new NextRequest("http://localhost:3000/api/account", {
        method: "DELETE",
        headers: {
          cookie: "calgym_demo_session=authenticated",
          "sec-fetch-site": "cross-site",
          origin: "https://evil.attacker.com",
        },
      })
    );
    expect(crossSiteDelete.status).toBe(403);

    vi.stubEnv("NODE_ENV", "production");
    expect(isAllowedAiBaseUrl("https://api.example.com/v1")).toBe(true);
    expect(isAllowedAiBaseUrl("http://api.example.com/v1")).toBe(false);
    expect(isAllowedAiBaseUrl("http://localhost:11434/v1")).toBe(true);
    vi.unstubAllEnvs();

    // Burst rate limit (>12/min) on /api/ai/analyze-meal triggers 429 before Vision API calls
    for (let i = 0; i < 12; i++) {
      const badReq = new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: "calgym_demo_session=authenticated",
        },
        body: JSON.stringify({ imageBase64: "short" }),
      });
      expect((await analyzeMeal(badReq)).status).toBe(422);
    }

    const throttledReq = new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: JSON.stringify({ imageBase64: "short" }),
    });
    expect((await analyzeMeal(throttledReq)).status).toBe(429);
  });

  it("rejects spoofed x-forwarded-host + referer CSRF and aborts oversized chunked streams without content-length", async () => {
    process.env.VERCEL = "1";
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "calgym.vercel.app";

    const spoofedOriginReq = new NextRequest("https://calgym.vercel.app/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "x-forwarded-host": "evil.attacker.com",
        origin: "https://evil.attacker.com",
      },
    });
    expect(verifySameOriginRequest(spoofedOriginReq)?.status).toBe(403);

    const spoofedRefererReq = new NextRequest("https://calgym.vercel.app/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "x-forwarded-host": "evil.attacker.com",
        referer: "https://evil.attacker.com/phish",
      },
    });
    expect(verifySameOriginRequest(spoofedRefererReq)?.status).toBe(403);

    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "";
    resetEstimateFoodRateLimiter();

    const encoder = new TextEncoder();
    const oversizedStream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('{"foodName":"'));
        controller.enqueue(encoder.encode("a".repeat(3000)));
        controller.enqueue(encoder.encode("b".repeat(3000)));
        controller.close();
      },
    });
    const streamReq = new NextRequest("http://localhost:3000/api/ai/estimate-food", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        cookie: "calgym_demo_session=authenticated",
      },
      body: oversizedStream,
      duplex: "half",
    } as unknown as ConstructorParameters<typeof NextRequest>[1]);
    expect((await estimateFood(streamReq)).status).toBe(413);
  });

  it("fails closed with 503 when rate-limit RPC errors in production Supabase mode", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";

    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetUser.mockResolvedValue({
      data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "57P01", message: "db temporarily unavailable" },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await analyzeMeal(
      new NextRequest("https://calgym.vercel.app/api/ai/analyze-meal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://calgym.vercel.app",
        },
        body: JSON.stringify({
          imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
        }),
      })
    );
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error.code).toBe("RATE_LIMIT_UNAVAILABLE");
  });

  it("handles /api/ai/analyze-meal 200 happy path and 429 daily quota exhaustion", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";
    process.env.AI_API_BASE_URL = "https://ai.example.com/v1";
    process.env.AI_API_KEY = "secret-ai-key";
    process.env.AI_VISION_MODEL = "astra-vision";

    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetUser.mockResolvedValue({
      data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });

    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_api_rate_limit") {
        return { data: [{ allowed: true, remaining: 11 }], error: null };
      }
      if (fn === "increment_ai_scan_if_under_limit") {
        return { data: [{ allowed: true, new_count: 3, reason: "OK" }], error: null };
      }
      return { data: null, error: null };
    });

    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                is_food: true,
                meal_name: "Chicken Rice Bowl",
                items: [
                  {
                    name: "Grilled Chicken",
                    serving_size: "180g",
                    calories_kcal: 300,
                    protein_g: 52,
                    carbs_g: 0,
                    fat_g: 7,
                  },
                ],
              }),
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", fetchSpy);

    const okRes = await analyzeMeal(
      new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.estimate.meal_name).toBe("Chicken Rice Bowl");
    expect(okJson.quota.used).toBe(3);
    expect(okJson.quota.remaining).toBe(7);

    // Exhausted quota returns 429 before invoking Vision API
    fetchSpy.mockClear();
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_api_rate_limit") {
        return { data: [{ allowed: true, remaining: 10 }], error: null };
      }
      if (fn === "increment_ai_scan_if_under_limit") {
        return {
          data: [{ allowed: false, new_count: 10, reason: "DAILY_LIMIT_REACHED" }],
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const limitRes = await analyzeMeal(
      new NextRequest("http://localhost:3000/api/ai/analyze-meal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
        }),
      })
    );
    expect(limitRes.status).toBe(429);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("routes OAuth users via /auth/callback to /onboarding when incomplete and / when onboarded", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://calgym.vercel.app";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";

    mockExchangeCodeForSession.mockResolvedValue({
      data: { user: { id: "11111111-1111-4111-8111-111111111111" } },
      error: null,
    });
    mockProfileMaybeSingle.mockResolvedValueOnce({
      data: { onboarding_completed: false },
    });

    const newRes = await authCallback(
      new NextRequest("https://calgym.vercel.app/auth/callback?code=oauth-1")
    );
    expect(newRes.status).toBe(307);
    expect(newRes.headers.get("location")).toBe("https://calgym.vercel.app/onboarding");

    mockProfileMaybeSingle.mockResolvedValueOnce({
      data: { onboarding_completed: true },
    });
    const returningRes = await authCallback(
      new NextRequest("https://calgym.vercel.app/auth/callback?code=oauth-2")
    );
    expect(returningRes.status).toBe(307);
    expect(returningRes.headers.get("location")).toBe("https://calgym.vercel.app/");
  });

  it("reports accurate remaining quota instead of a fake refund when decrement_ai_scan fails", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";
    process.env.AI_API_BASE_URL = "https://ai.example.com/v1";
    process.env.AI_API_KEY = "secret-ai-key";
    vi.stubEnv("NODE_ENV", "production");

    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetUser.mockResolvedValue({
      data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_api_rate_limit") {
        return { data: [{ allowed: true, remaining: 11 }], error: null };
      }
      if (fn === "increment_ai_scan_if_under_limit") {
        return { data: [{ allowed: true, new_count: 4, reason: "OK" }], error: null };
      }
      if (fn === "decrement_ai_scan") {
        return { data: null, error: { code: "57P01", message: "db error" } };
      }
      return { data: null, error: null };
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      })
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await analyzeMeal(
      new NextRequest("https://calgym.vercel.app/api/ai/analyze-meal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://calgym.vercel.app",
        },
        body: JSON.stringify({
          imageBase64: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/",
        }),
      })
    );
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.quota.used).toBe(4);
    expect(json.quota.remaining).toBe(6);
    expect(json.error.message).toContain("Automatic quota refund did not complete");
  });

  it("reports accurate remaining quota in estimate-food when decrement_ai_scan fails on fallback", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_anon_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_service_role_key";
    process.env.AI_API_BASE_URL = "https://ai.example.com/v1";
    process.env.AI_API_KEY = "secret-ai-key";
    vi.stubEnv("NODE_ENV", "production");

    const userId = "11111111-1111-4111-8111-111111111111";
    mockGetUser.mockResolvedValue({
      data: { user: { id: userId, email_confirmed_at: "2026-01-01T00:00:00Z" } },
    });
    mockRpc.mockImplementation(async (fn: string) => {
      if (fn === "consume_api_rate_limit") {
        return { data: [{ allowed: true, remaining: 19 }], error: null };
      }
      if (fn === "increment_ai_scan_if_under_limit") {
        return { data: [{ allowed: true, new_count: 4, reason: "OK" }], error: null };
      }
      if (fn === "decrement_ai_scan") {
        return { data: null, error: { code: "57P01", message: "db error" } };
      }
      return { data: null, error: null };
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
      })
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await estimateFood(
      new NextRequest("https://calgym.vercel.app/api/ai/estimate-food", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "https://calgym.vercel.app",
        },
        body: JSON.stringify({ foodName: "Dragonfruit Chia Parfait" }),
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.estimate.source).toBe("dictionary");
    expect(json.estimate.aiFallback).toBe(true);
    expect(json.refundedQuota.used).toBe(4);
    expect(json.refundedQuota.remaining).toBe(6);
  });
});
