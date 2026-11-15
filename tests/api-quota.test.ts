import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

const mockRpc = vi.fn();
const mockMaybeSingle = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    rpc: mockRpc,
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: mockMaybeSingle,
          }),
        }),
      }),
    }),
  })),
}));

import {
  reserveAiScanQuota,
  refundAiScanQuota,
  getUserDailyQuotaStatus,
  resetDemoQuotaStoreForTests,
} from "@/lib/ai/quota-ledger";

describe("quota-ledger (atomic reserve-first and refund-on-failure)", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    resetDemoQuotaStoreForTests();
    mockRpc.mockReset();
    mockMaybeSingle.mockReset();
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnon;
  });

  it("enforces per-user daily scan limit and refunds quota on failure", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    const userId = "user-123";
    const scanDate = "2026-11-15";

    for (let i = 1; i <= 10; i++) {
      const res = await reserveAiScanQuota({
        userId,
        scanDate,
        userLimitOverride: 10,
      });
      expect(res.allowed).toBe(true);
      expect(res.used).toBe(i);
      expect(res.remaining).toBe(10 - i);
    }

    const blocked = await reserveAiScanQuota({
      userId,
      scanDate,
      userLimitOverride: 10,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("USER_LIMIT_REACHED");

    const afterRefund = await refundAiScanQuota({ userId, scanDate });
    expect(afterRefund).toBe(9);

    const status = await getUserDailyQuotaStatus({ userId, scanDate });
    expect(status.used).toBe(9);
    expect(status.remaining).toBe(1);
  });

  it("enforces optional global daily scan limit across users", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";
    const scanDate = "2026-11-15";
    const first = await reserveAiScanQuota({
      userId: "u1",
      scanDate,
      userLimitOverride: 10,
      globalLimitOverride: 1,
    });
    expect(first.allowed).toBe(true);

    const second = await reserveAiScanQuota({
      userId: "u2",
      scanDate,
      userLimitOverride: 10,
      globalLimitOverride: 1,
    });
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe("GLOBAL_LIMIT_REACHED");
  });

  it("falls back cleanly to in-memory quota ledger when Supabase returns 42501 permission denied", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key";

    mockMaybeSingle.mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "permission denied for table ai_usage_daily",
      },
    });
    mockRpc.mockResolvedValue({
      data: null,
      error: {
        code: "42501",
        message: "permission denied for table ai_usage_daily",
      },
    });

    const userId = "9456a9e1-ce67-42e5-9a70-2fb3ad78762a";
    const scanDate = "2026-11-15";

    const initialStatus = await getUserDailyQuotaStatus({ userId, scanDate });
    expect(initialStatus.used).toBe(0);
    expect(initialStatus.remaining).toBe(10);

    const reserved = await reserveAiScanQuota({
      userId,
      scanDate,
      userLimitOverride: 10,
    });
    expect(reserved.allowed).toBe(true);
    expect(reserved.used).toBe(1);
    expect(reserved.remaining).toBe(9);

    const refunded = await refundAiScanQuota({ userId, scanDate });
    expect(refunded).toBe(0);
  });
});
