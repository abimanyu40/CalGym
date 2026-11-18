import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockGetUser = vi.fn();

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

import { proxy as middleware } from "@/proxy";
import { getAuthCallbackUrl, normalizeSiteOrigin } from "@/lib/supabase/config";

describe("middleware auth & callback routing", () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    mockGetUser.mockReset();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test_key";
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnon;
  });

  it("allows confirmed signed-in users through /auth/callback without redirecting to /", async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email_confirmed_at: "2026-11-15T10:00:00.000Z",
        },
      },
    });

    const req = new NextRequest(
      "http://localhost:3000/auth/callback?code=oauth-code&next=/settings"
    );
    const res = await middleware(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects confirmed signed-in users away from /login to /", async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email_confirmed_at: "2026-11-15T10:00:00.000Z",
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/login");
    const res = await middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/");
  });

  it("redirects signed-out users on protected routes to /login", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: null },
    });

    const req = new NextRequest("http://localhost:3000/");
    const res = await middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("redirects unverified users on protected routes to /verify-email", async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email_confirmed_at: null,
        },
      },
    });

    const req = new NextRequest("http://localhost:3000/");
    const res = await middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/verify-email");
  });

  it("normalizes site origins and builds production auth callback URLs", () => {
    expect(normalizeSiteOrigin("cal-gym.vercel.app/")).toBe(
      "https://cal-gym.vercel.app"
    );
    expect(normalizeSiteOrigin("https://cal-gym.vercel.app///")).toBe(
      "https://cal-gym.vercel.app"
    );
    expect(normalizeSiteOrigin("")).toBe("");

    const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    const prevVercelProd = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = "https://cal-gym.vercel.app/";
      expect(getAuthCallbackUrl("/onboarding")).toBe(
        "https://cal-gym.vercel.app/auth/callback?next=%2Fonboarding"
      );

      delete process.env.NEXT_PUBLIC_SITE_URL;
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL = "cal-gym.vercel.app";
      expect(getAuthCallbackUrl("/")).toBe(
        "https://cal-gym.vercel.app/auth/callback?next=%2F"
      );
    } finally {
      if (prevSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
      if (prevVercelProd === undefined) {
        delete process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
      } else {
        process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL = prevVercelProd;
      }
    }
  });

  it("emits unique per-request CSP nonces without unsafe-inline in script-src", async () => {
    mockGetUser.mockResolvedValue({
      data: {
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          email_confirmed_at: "2026-11-15T10:00:00.000Z",
        },
      },
    });

    const resA = await middleware(new NextRequest("http://localhost:3000/"));
    const resB = await middleware(new NextRequest("http://localhost:3000/"));

    const cspA = resA.headers.get("Content-Security-Policy") ?? "";
    const cspB = resB.headers.get("Content-Security-Policy") ?? "";

    const nonceMatchA = cspA.match(/script-src[^;]*'nonce-([^']+)'/);
    const nonceMatchB = cspB.match(/script-src[^;]*'nonce-([^']+)'/);

    expect(nonceMatchA?.[1]).toBeTruthy();
    expect(nonceMatchB?.[1]).toBeTruthy();
    expect(nonceMatchA?.[1]).not.toBe(nonceMatchB?.[1]);
    expect(cspA).toContain("'strict-dynamic'");
    expect(cspA).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });
});
